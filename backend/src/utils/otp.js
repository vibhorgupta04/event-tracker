/**
 * One-time codes (they prove a new email or mobile number when it is added to
 * a profile; sign-up and password reset use emailed links, utils/emailLink.js):
 *
 *   createOtp(identifier, channel)   make a 6-digit code, store its hash, deliver it
 *   checkOtp(identifier, code)       passes once for the right code, then the code is gone
 *
 * Delivery:
 *   email  sent through SMTP or Resend (utils/email.js) when one is
 *          configured, otherwise only logged.
 *   phone  no SMS provider yet: logged only. In production a phone code is
 *          refused up front, because the user would never receive it.
 * Outside production the code is also logged and returned to the app as
 * `devCode` (routes/auth.js), so it works locally with no provider.
 * If delivery fails the pending code is dropped, so the user can retry
 * at once instead of waiting out RESEND_SECONDS.
 */
const crypto = require('crypto');
const env = require('../config/env');
const Otp = require('../models/Otp');
const { sendEmail } = require('./email');
const { badRequest, tooMany } = require('./httpError');

/**
 * Keyed hash of a code, so a leaked database does not leak live codes.
 * @param {string} identifier
 * @param {string} code
 * @returns {string}
 */
function hashCode(identifier, code) {
  return crypto.createHmac('sha256', env.jwtSecret).update(`${identifier}:${code}`).digest('hex');
}

/**
 * Refuse channels that cannot deliver a code here (phone in production).
 * @param {'email'|'phone'} channel
 */
function assertDeliverable(channel) {
  if (channel === 'phone' && env.isProd) {
    throw badRequest('Verifying a mobile number is not available yet. Please use your email.');
  }
}

/**
 * Send the code to the user: email through SMTP/Resend, phone only logged.
 * Outside production a failed email is only logged, because the API returns
 * the code as `devCode` anyway (e.g. Resend's test sender refuses any
 * address but the Resend account's own).
 * @param {'email'|'phone'} channel
 * @param {string} identifier
 * @param {string} code
 */
async function deliver(channel, identifier, code) {
  if (!env.isProd) console.log(`[otp] ${channel} ${identifier} -> ${code}`);
  if (channel !== 'email') return;

  try {
    await sendCodeEmail(identifier, code);
  } catch (err) {
    if (env.isProd) throw err;
    console.warn('[otp] email not sent (dev: use the code above):', err.message);
  }
}

/**
 * Email a code.
 * @param {string} to
 * @param {string} code
 */
async function sendCodeEmail(to, code) {
  const lead = 'Your Event Expenses code is';
  await sendEmail({
    to,
    subject: `${code} is your Event Expenses code`,
    text:
      `${lead} ${code}\n\n` +
      `It expires in ${Otp.TTL_MINUTES} minutes. If you didn't ask for it, you can ignore this email.`,
    html: `<div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:420px;margin:0 auto;padding:24px;color:#111">
  <p style="margin:0 0 12px">${lead}</p>
  <p style="margin:0 0 16px;font-size:32px;font-weight:700;letter-spacing:6px">${code}</p>
  <p style="margin:0;color:#555;font-size:14px">It expires in ${Otp.TTL_MINUTES} minutes. If you didn't ask for it, you can ignore this email.</p>
</div>`,
  });
}

/**
 * Create (or replace) the pending code for an identifier and deliver it.
 * Refuses a new code while the previous one is younger than RESEND_SECONDS.
 * @param {string} identifier  normalised email or phone
 * @param {'email'|'phone'} channel
 * @returns {Promise<string>}  the plain code (only ever returned in dev)
 */
async function createOtp(identifier, channel) {
  assertDeliverable(channel);
  const existing = await Otp.findOne({ identifier });
  if (existing && Date.now() - existing.updatedAt.getTime() < Otp.RESEND_SECONDS * 1000) {
    throw tooMany(`Please wait ${Otp.RESEND_SECONDS} seconds before asking for a new code`);
  }

  const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  await Otp.findOneAndUpdate(
    { identifier },
    {
      identifier,
      channel,
      codeHash: hashCode(identifier, code),
      attempts: 0,
      expiresAt: new Date(Date.now() + Otp.TTL_MINUTES * 60 * 1000),
    },
    { upsert: true, setDefaultsOnInsert: true }
  );

  try {
    await deliver(channel, identifier, code);
  } catch (err) {
    await Otp.deleteOne({ identifier });
    throw err;
  }
  return code;
}

/**
 * Check a code. A match deletes it (single use); a miss counts an attempt and
 * the code is deleted after MAX_ATTEMPTS misses. Throws 400 on any failure.
 * @param {string} identifier
 * @param {string} code
 * @returns {Promise<void>}
 */
async function checkOtp(identifier, code) {
  const otp = await Otp.findOne({ identifier });
  if (!otp || otp.expiresAt.getTime() < Date.now()) {
    throw badRequest('Code expired. Please request a new one.');
  }

  const given = Buffer.from(hashCode(identifier, String(code || '').trim()));
  const stored = Buffer.from(otp.codeHash);
  const ok = given.length === stored.length && crypto.timingSafeEqual(given, stored);

  if (!ok) {
    otp.attempts += 1;
    if (otp.attempts >= Otp.MAX_ATTEMPTS) {
      await otp.deleteOne();
      throw badRequest('Too many wrong attempts. Please request a new code.');
    }
    await otp.save();
    throw badRequest('Incorrect code');
  }

  await otp.deleteOne();
}

module.exports = { createOtp, checkOtp };
