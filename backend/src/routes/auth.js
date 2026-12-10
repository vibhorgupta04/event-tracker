/**
 * Sign-in with a one-time code (no passwords):
 *
 *   POST /auth/otp/request    { email } or { phone }            send a 6-digit code
 *   POST /auth/otp/verify     { email | phone, code, name? }    check it, return a session
 *
 * The same two calls handle sign-up and sign-in: verifying a code for an
 * email or phone nobody has used yet creates the account (`isNew: true`).
 * Exactly one of email / phone is accepted per call. Both routes are rate
 * limited per IP on top of the per-code attempt limit in utils/otp.js.
 */
const express = require('express');
const { rateLimit } = require('express-rate-limit');
const env = require('../config/env');
const User = require('../models/User');
const { createOtp, checkOtp } = require('../utils/otp');
const { signToken } = require('../middleware/auth');
const { cleanEmail, cleanPhone, cleanText } = require('../utils/validate');
const { badRequest } = require('../utils/httpError');

const router = express.Router();

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many attempts, try again in a few minutes' },
});
router.use(limiter);

/**
 * Pull the single identifier out of a body.
 * @param {{ email?: string, phone?: string }} body
 * @returns {{ channel: 'email'|'phone', identifier: string, field: 'email'|'phone' }}
 */
function readIdentifier(body = {}) {
  const hasEmail = Boolean(body.email);
  const hasPhone = Boolean(body.phone);
  if (hasEmail === hasPhone) throw badRequest('Provide either an email or a mobile number');
  return hasEmail
    ? { channel: 'email', field: 'email', identifier: cleanEmail(body.email) }
    : { channel: 'phone', field: 'phone', identifier: cleanPhone(body.phone) };
}

/**
 * POST /auth/otp/request
 * Sends a code. Answers the same way whether or not an account exists, apart
 * from `isNew`, which the app uses to ask for a name on the code screen.
 */
router.post('/otp/request', async (req, res) => {
  const { channel, field, identifier } = readIdentifier(req.body);
  const code = await createOtp(identifier, channel);
  const isNew = !(await User.exists({ [field]: identifier }));

  res.json({
    sent: true,
    channel,
    isNew,
    ...(env.isProd ? {} : { devCode: code }),
  });
});

/**
 * POST /auth/otp/verify
 * Checks the code, then finds or creates the user and returns a JWT.
 */
router.post('/otp/verify', async (req, res) => {
  const { field, identifier } = readIdentifier(req.body);
  const name = cleanText(req.body.name, { field: 'Name', max: 80 });

  await checkOtp(identifier, req.body.code);

  let user = await User.findOne({ [field]: identifier });
  const isNew = !user;
  if (!user) user = await User.create({ [field]: identifier, name });
  else if (name && !user.name) {
    user.name = name;
    await user.save();
  }

  res.json({ token: signToken(user), user: user.toPublic(), isNew });
});

module.exports = router;
