/**
 * Outgoing email (Resend):
 *
 *   emailEnabled            true when RESEND_API_KEY is set
 *   sendEmail({ to, subject, text, html })
 *
 *   Sends through Resend's REST API (POST https://api.resend.com/emails)
 *   with Node's built-in fetch, so there is no SDK dependency. The sender is
 *   EMAIL_FROM; until a domain is verified in Resend, only the default
 *   `onboarding@resend.dev` works, and it can only deliver to the email
 *   address of the Resend account itself.
 *
 *   Without RESEND_API_KEY (local dev) the email is logged instead of sent.
 *   A provider failure throws an HttpError 502 with a user-safe message;
 *   the provider's own error is logged, never returned.
 */
const env = require('../config/env');
const { HttpError } = require('./httpError');

const RESEND_URL = 'https://api.resend.com/emails';
const TIMEOUT_MS = 10000;

const emailEnabled = Boolean(env.resendApiKey);

/**
 * Send one email, or log it when no provider is configured.
 * @param {{ to: string, subject: string, text: string, html?: string }} message
 * @returns {Promise<void>}
 */
async function sendEmail({ to, subject, text, html }) {
  if (!emailEnabled) {
    console.log(`[email] (not sent: RESEND_API_KEY unset) to=${to} subject="${subject}"`);
    return;
  }

  let res;
  try {
    res = await fetch(RESEND_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.resendApiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: env.emailFrom, to: [to], subject, text, ...(html ? { html } : {}) }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    console.error('[email] request failed:', err.message);
    throw new HttpError(502, "We couldn't send the email right now. Please try again.");
  }

  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    console.error(`[email] Resend ${res.status}:`, detail.slice(0, 500));
    throw new HttpError(502, "We couldn't send the email right now. Please try again.");
  }
}

module.exports = { sendEmail, emailEnabled };
