/**
 * Emailed one-time links (sign-up verification, password reset):
 *
 *   createLink(email, purpose, { signup? })   make a token, store its hash, email the link
 *   peekLink(token, purpose)                  check a token is live without using it
 *   useLink(token, purpose)                   use a token: passes once, then it is gone
 *
 * The link points at the web app (APP_URL): /verify-email?token=… or
 * /reset-password?token=…, and that page calls the API. Opening the link
 * itself never changes anything (email scanners open links), only the page's
 * follow-up POST does.
 *
 * Delivery goes through utils/email.js. Outside production the link is also
 * logged and returned to the app as `devLink` (routes/auth.js), so the flow
 * works locally with no email provider. If delivery fails the pending link is
 * dropped, so the user can retry at once instead of waiting out RESEND_SECONDS.
 */
const crypto = require('crypto');
const env = require('../config/env');
const LinkToken = require('../models/LinkToken');
const { sendEmail } = require('./email');
const { badRequest, tooMany } = require('./httpError');

const EXPIRED = 'This link has expired or was already used. Please request a new one.';

/** Page each kind of link opens, and the wording of its email. */
const KINDS = {
  signup: {
    path: 'verify-email',
    subject: 'Verify your email for Event Expenses',
    lead: 'Thanks for signing up for Event Expenses. Verify your email to finish creating your account.',
    button: 'Verify my email',
  },
  reset: {
    path: 'reset-password',
    subject: 'Reset your Event Expenses password',
    lead: 'We got a request to reset your Event Expenses password. Use the link below to choose a new one.',
    button: 'Choose a new password',
  },
};

/**
 * SHA-256 of a token. Tokens are 256 random bits, so a plain hash is enough.
 * @param {string} token
 * @returns {string}
 */
function hashToken(token) {
  return crypto.createHash('sha256').update(String(token || '')).digest('hex');
}

/**
 * Email the link to the user. Outside production a failed email is only
 * logged, because the API returns the link as `devLink` anyway.
 * @param {string} to
 * @param {'signup'|'reset'} purpose
 * @param {string} url
 */
async function deliver(to, purpose, url) {
  const kind = KINDS[purpose];
  const minutes = LinkToken.TTL_MINUTES[purpose];
  const expires = minutes >= 120 ? `${Math.round(minutes / 60)} hours` : `${minutes} minutes`;
  const note = `This link expires in ${expires}. If you didn't ask for it, you can ignore this email.`;

  if (!env.isProd) console.log(`[link] ${purpose} ${to} -> ${url}`);
  try {
    await sendEmail({
      to,
      subject: kind.subject,
      text: `${kind.lead}\n\n${url}\n\n${note}`,
      html: `<div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:420px;margin:0 auto;padding:24px;color:#111">
  <p style="margin:0 0 16px">${kind.lead}</p>
  <p style="margin:0 0 20px"><a href="${url}" style="display:inline-block;padding:12px 20px;background:#4f46e5;color:#fff;text-decoration:none;border-radius:8px;font-weight:600">${kind.button}</a></p>
  <p style="margin:0 0 12px;color:#555;font-size:13px">Or paste this link into your browser:<br><span style="word-break:break-all">${url}</span></p>
  <p style="margin:0;color:#555;font-size:13px">${note}</p>
</div>`,
    });
  } catch (err) {
    if (env.isProd) throw err;
    console.warn('[link] email not sent (dev: use the link above):', err.message);
  }
}

/**
 * Create (or replace) the pending link for an email and purpose, and email it.
 * Refuses a new one while the previous one is younger than RESEND_SECONDS.
 * @param {string} email  normalised email
 * @param {'signup'|'reset'} purpose
 * @param {{ signup?: { name: string, phone: string, passwordHash: string } }} [options]
 *   signup: the pending account, kept with the link until it is opened
 * @returns {Promise<string>}  the link (only ever returned to the app in dev)
 */
async function createLink(email, purpose, { signup = null } = {}) {
  if (!env.appUrl) throw new Error('APP_URL is not set, so emailed links cannot be built');

  const existing = await LinkToken.findOne({ email, purpose });
  if (existing && Date.now() - existing.updatedAt.getTime() < LinkToken.RESEND_SECONDS * 1000) {
    throw tooMany(`Please wait ${LinkToken.RESEND_SECONDS} seconds before asking for a new link`);
  }

  const token = crypto.randomBytes(32).toString('base64url');
  await LinkToken.findOneAndUpdate(
    { email, purpose },
    {
      email,
      purpose,
      tokenHash: hashToken(token),
      signup,
      expiresAt: new Date(Date.now() + LinkToken.TTL_MINUTES[purpose] * 60 * 1000),
    },
    { upsert: true, setDefaultsOnInsert: true }
  );

  const url = `${env.appUrl}/${KINDS[purpose].path}?token=${token}`;
  try {
    await deliver(email, purpose, url);
  } catch (err) {
    await LinkToken.deleteOne({ email, purpose });
    throw err;
  }
  return url;
}

/**
 * Check a token is live without using it (so a page can say "expired" before
 * the user types anything). Throws 400 when it is unknown, used or expired.
 * @param {string} token
 * @param {'signup'|'reset'} purpose
 * @returns {Promise<{ email: string }>}
 */
async function peekLink(token, purpose) {
  const link = await LinkToken.findOne({ tokenHash: hashToken(token), purpose, expiresAt: { $gt: new Date() } });
  if (!link) throw badRequest(EXPIRED);
  return { email: link.email };
}

/**
 * Use a token. The link is deleted in the same step, so it works only once
 * even if two requests race. Throws 400 when it is unknown, used or expired.
 * @param {string} token
 * @param {'signup'|'reset'} purpose
 * @returns {Promise<{ email: string, signup: object|null }>}  the link, with any pending sign-up
 */
async function useLink(token, purpose) {
  const link = await LinkToken.findOneAndDelete({ tokenHash: hashToken(token), purpose, expiresAt: { $gt: new Date() } });
  if (!link) throw badRequest(EXPIRED);
  return { email: link.email, signup: link.signup ? link.signup.toObject() : null };
}

module.exports = { createLink, peekLink, useLink };
