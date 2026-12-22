/**
 * Sign-up, sign-in and password reset:
 *
 *   POST /auth/signup           { name, email, mobile, password }  check the details, email a verify link
 *   POST /auth/signup/verify    { token }                          the link was opened: create the
 *                                                                  account, return a session
 *   POST /auth/login            { email | phone, password }        sign in with a password
 *   POST /auth/password/forgot  { email }                          email a reset link (existing accounts)
 *   GET  /auth/password/check   ?token=                            is a reset link still good? -> { email }
 *   POST /auth/password/reset   { token, password }                set the new password, return a session
 *   POST /auth/otp/request      { email | phone }                  send a 6-digit code, to prove a new
 *                                                                  email / mobile on a profile
 *
 * Sign-up takes every detail first and checks them all (email and mobile not
 * used, password long enough) before any email is sent. The details are kept
 * with the emailed link (password already hashed) and the account is only
 * created once the link is opened, so an unfinished sign-up never holds an
 * email or mobile number and expires with its link. The mobile number is not
 * checked by SMS (no provider yet); it lets the account sign in by mobile +
 * password. Posting /auth/signup again sends a fresh link (the resend).
 *
 * Forgot password: the emailed link opens a page in the web app (APP_URL)
 * that checks the link, asks for a new password and posts it to
 * /auth/password/reset, which also signs the user in. Accounts made before
 * passwords existed use the same flow to set their first one.
 *
 * Links are single use and live in models/LinkToken.js (utils/emailLink.js).
 * Every route is rate limited per IP; failed password sign-ins are also
 * limited per email/phone, on top of the per-email throttle on new links.
 */
const express = require('express');
const { rateLimit } = require('express-rate-limit');
const env = require('../config/env');
const User = require('../models/User');
const { createOtp } = require('../utils/otp');
const { createLink, peekLink, useLink } = require('../utils/emailLink');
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
const NO_ACCOUNT = 'No account uses this email. Create an account first.';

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
 * Validates every detail, keeps them with a fresh link and emails it.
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
  const link = await createLink(email, 'signup', { signup: { name, phone, passwordHash } });

  res.json({ sent: true, email, ...(env.isProd ? {} : { devLink: link }) });
});

/**
 * POST /auth/signup/verify
 * The emailed link was opened: creates the account from the kept details.
 */
router.post('/signup/verify', async (req, res) => {
  const { email, signup } = await useLink(req.body?.token, 'signup');
  if (!signup) throw badRequest('This link has expired or was already used. Please sign up again.');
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
 * POST /auth/password/forgot
 * Emails a reset link to an existing account's email.
 */
router.post('/password/forgot', async (req, res) => {
  const email = cleanEmail(req.body?.email);
  if (!(await User.exists({ email }))) throw notFound(NO_ACCOUNT);

  const link = await createLink(email, 'reset');
  res.json({ sent: true, email, ...(env.isProd ? {} : { devLink: link }) });
});

/**
 * GET /auth/password/check
 * Tells the reset page whether its link is still good, before the user types
 * a new password. Does not use the link.
 */
router.get('/password/check', async (req, res) => {
  res.json(await peekLink(req.query.token, 'reset'));
});

/**
 * POST /auth/password/reset
 * Uses the link to save a new password and signs the user in. The password is
 * checked first, so a too-short one does not burn the link.
 */
router.post('/password/reset', async (req, res) => {
  const password = cleanPassword(req.body?.password);
  const { email } = await useLink(req.body?.token, 'reset');

  const user = await User.findOne({ email });
  if (!user) throw notFound(NO_ACCOUNT);
  user.passwordHash = await hashPassword(password);
  await user.save();

  res.json({ token: signToken(user), user: user.toPublic(), isNew: false });
});

/**
 * POST /auth/otp/request
 * Sends a 6-digit code to prove a new email or mobile number for the profile
 * (POST /me/contact), which by design has no account yet. `isNew` tells the
 * app no account has this email or number.
 */
router.post('/otp/request', async (req, res) => {
  const { channel, field, identifier } = readIdentifier(req.body);
  const isNew = !(await User.exists({ [field]: identifier }));
  const code = await createOtp(identifier, channel);

  res.json({
    sent: true,
    channel,
    isNew,
    ...(env.isProd ? {} : { devCode: code }),
  });
});

module.exports = router;
