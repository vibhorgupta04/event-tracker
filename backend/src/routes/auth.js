/**
 * Sign-up and sign-in:
 *
 *   POST /auth/signup         { name, email, mobile, password }  check the details, email a code
 *   POST /auth/signup/verify  { email, code }                    create the account, return a session
 *   POST /auth/login          { email | phone, password }        sign in with a password
 *   POST /auth/otp/request    { email | phone, existing? }       send a 6-digit code; with
 *                                                                `existing: true`, 404 if no account
 *   POST /auth/otp/verify     { email | phone, code, password? }  sign in with a code; with
 *                                                                `password`, also set a new one
 *
 * Sign-up takes every detail first and checks them all (email and mobile not
 * used, password long enough) before any email is sent. The details are kept
 * with the emailed code (password already hashed) and the account is only
 * created once the code is entered, so an unfinished sign-up never holds an
 * email or mobile number and expires with its code. The mobile number is not
 * checked by SMS (no provider yet); it lets the account sign in by mobile +
 * password. Posting /auth/signup again sends a fresh code (the resend).
 *
 * Sign-in: email or mobile + password. A code from /auth/otp/request also
 * signs an existing account in, and setting `password` with it is "forgot
 * password" (and how accounts from before passwords set their first one).
 * A code never creates an account; that is /auth/signup's job.
 *
 * Exactly one of email / phone is accepted per call. Every route is rate
 * limited per IP; failed password sign-ins are also limited per email/phone,
 * on top of the per-code attempt limit in utils/otp.js.
 */
const express = require('express');
const { rateLimit } = require('express-rate-limit');
const env = require('../config/env');
const User = require('../models/User');
const Otp = require('../models/Otp');
const { createOtp, checkOtp } = require('../utils/otp');
const { signToken } = require('../middleware/auth');
const { cleanEmail, cleanPhone, cleanText } = require('../utils/validate');
const { cleanPassword, hashPassword, verifyPassword } = require('../utils/password');
const { badRequest, unauthorized, notFound, HttpError } = require('../utils/httpError');

const router = express.Router();

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many attempts, try again in a few minutes' },
});
router.use(limiter);

// Failed password sign-ins per email/phone, so guessing one account's
// password is slow even when spread over many IPs.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `login:${String(req.body?.email || req.body?.phone || '').trim().toLowerCase()}`,
  message: { error: 'Too many wrong passwords. Try again later or reset your password.' },
});

// Hash compared against when no account matches, so a missing account and a
// wrong password take the same time to answer.
const dummyHash = hashPassword('not-a-real-password');

const WRONG_LOGIN = 'Incorrect email/mobile number or password';
const EMAIL_TAKEN = 'An account with this email already exists. Sign in instead.';
const MOBILE_TAKEN = 'That mobile number is already used by another account';
const NO_ACCOUNT = 'No account uses this email or mobile number. Create an account first.';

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
 * Throw 409 if an account already uses this email or mobile number.
 * @param {{ email?: string, phone?: string }} contact
 */
async function assertUnused({ email, phone }) {
  if (email && (await User.exists({ email }))) throw new HttpError(409, EMAIL_TAKEN);
  if (phone && (await User.exists({ phone }))) throw new HttpError(409, MOBILE_TAKEN);
}

/**
 * POST /auth/signup
 * Validates every detail, keeps them with a fresh code and emails it.
 */
router.post('/signup', async (req, res) => {
  const body = req.body || {};
  const name = cleanText(body.name, { field: 'Full name', max: 80, required: true });
  const email = cleanEmail(body.email);
  if (!String(body.mobile || '').trim()) throw badRequest('Enter your mobile number');
  const phone = cleanPhone(body.mobile);
  const password = cleanPassword(body.password);
  await assertUnused({ email, phone });

  const passwordHash = await hashPassword(password);
  const code = await createOtp(email, 'email', { signup: { name, phone, passwordHash } });

  res.json({ sent: true, email, ...(env.isProd ? {} : { devCode: code }) });
});

/**
 * POST /auth/signup/verify
 * Checks the emailed code and creates the account from the kept details.
 */
router.post('/signup/verify', async (req, res) => {
  const email = cleanEmail(req.body?.email);
  if (!(await Otp.exists({ identifier: email, signup: { $ne: null } }))) {
    throw badRequest('This sign-up has expired. Please fill in your details again.');
  }

  const { signup } = await checkOtp(email, req.body.code);
  if (!signup) throw badRequest('This sign-up has expired. Please fill in your details again.');
  // Taken meanwhile (another sign-up finished first)?
  await assertUnused({ email, phone: signup.phone });

  let user;
  try {
    user = await User.create({ email, name: signup.name, phone: signup.phone, passwordHash: signup.passwordHash });
  } catch (err) {
    if (err.code === 11000) throw new HttpError(409, EMAIL_TAKEN);
    throw err;
  }

  res.status(201).json({ token: signToken(user), user: user.toPublic(), isNew: true });
});

/**
 * POST /auth/login
 * Email or mobile + password. One message for every failure, so it does not
 * reveal which emails or numbers have accounts.
 */
router.post('/login', loginLimiter, async (req, res) => {
  const { field, identifier } = readIdentifier(req.body);
  const user = await User.findOne({ [field]: identifier });

  const ok = await verifyPassword(req.body.password, user?.passwordHash || (await dummyHash));
  if (!user || !user.passwordHash || !ok) throw unauthorized(WRONG_LOGIN);

  res.json({ token: signToken(user), user: user.toPublic() });
});

/**
 * POST /auth/otp/request
 * Sends a code (sign-in, password reset, or a new email/mobile for the
 * profile, which by design has no account yet). `isNew` tells the app no
 * account has this email or number; `existing: true` refuses that case.
 */
router.post('/otp/request', async (req, res) => {
  const { channel, field, identifier } = readIdentifier(req.body);
  const isNew = !(await User.exists({ [field]: identifier }));
  // Sign-in / reset: say so up front instead of emailing a code that cannot be used.
  if (req.body.existing && isNew) throw notFound(NO_ACCOUNT);
  const code = await createOtp(identifier, channel);

  res.json({
    sent: true,
    channel,
    isNew,
    ...(env.isProd ? {} : { devCode: code }),
  });
});

/**
 * POST /auth/otp/verify
 * Signs an existing account in with a code, setting a new password when one
 * is given. Returns a JWT.
 */
router.post('/otp/verify', async (req, res) => {
  const { field, identifier } = readIdentifier(req.body);
  const password = req.body.password !== undefined ? cleanPassword(req.body.password) : null;

  const user = await User.findOne({ [field]: identifier });
  if (!user) throw notFound(NO_ACCOUNT);

  await checkOtp(identifier, req.body.code);

  if (password) {
    user.passwordHash = await hashPassword(password);
    await user.save();
  }

  res.json({ token: signToken(user), user: user.toPublic(), isNew: false });
});

module.exports = router;
