/**
 * One-time codes:
 *
 *   createOtp(identifier, channel)   make a 6-digit code, store its hash, deliver it
 *   checkOtp(identifier, code)       true once for the right code, then the code is gone
 *
 * Delivery: no SMS or email provider is wired in yet. `deliver` logs the code
 * to the server console, and outside production the API also returns it as
 * `devCode` so the app can be tested end to end. To go live, send the code
 * from `deliver` with your provider (Twilio, MSG91, SES, SMTP...) and set
 * NODE_ENV=production so the code stops being returned.
 */
const crypto = require('crypto');
const env = require('../config/env');
const Otp = require('../models/Otp');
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
 * Send the code to the user. Replace the body with a real provider.
 * @param {'email'|'phone'} channel
 * @param {string} identifier
 * @param {string} code
 */
async function deliver(channel, identifier, code) {
  console.log(`[otp] ${channel} ${identifier} -> ${code}`);
}

/**
 * Create (or replace) the pending code for an identifier and deliver it.
 * Refuses a new code while the previous one is younger than RESEND_SECONDS.
 * @param {string} identifier  normalised email or phone
 * @param {'email'|'phone'} channel
 * @returns {Promise<string>}  the plain code (only ever returned in dev)
 */
async function createOtp(identifier, channel) {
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

  await deliver(channel, identifier, code);
  return code;
}

/**
 * Check a code. A match deletes it (single use); a miss counts an attempt and
 * the code is deleted after MAX_ATTEMPTS misses. Throws 400 on any failure.
 * @param {string} identifier
 * @param {string} code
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
