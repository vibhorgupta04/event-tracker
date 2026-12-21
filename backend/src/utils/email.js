/**
 * Outgoing email (SMTP or Resend):
 *
 *   emailEnabled            true when SMTP or Resend is configured
 *   sendEmail({ to, subject, text, html })
 *
 *   Two providers, picked by which settings are present:
 *     SMTP     SMTP_HOST + SMTP_USER + SMTP_PASS (e.g. Gmail with an app
 *              password: smtp.gmail.com, port 465). Needs no domain, so it
 *              works before you own one. Sent with nodemailer.
 *     Resend   RESEND_API_KEY. Sent through Resend's REST API with Node's
 *              built-in fetch. Until a domain is verified in Resend, its
 *              default `onboarding@resend.dev` sender can only deliver to
 *              the Resend account's own address.
 *   SMTP wins when both are set. The sender is EMAIL_FROM; with SMTP it
 *   defaults to SMTP_USER (Gmail rewrites any other address to it anyway).
 *
 *   With neither (local dev) the email is logged instead of sent.
 *   A provider failure throws an HttpError 502 with a user-safe message;
 *   the provider's own error is logged, never returned.
 */
const nodemailer = require('nodemailer');
const env = require('../config/env');
const { HttpError } = require('./httpError');

const RESEND_URL = 'https://api.resend.com/emails';
const TIMEOUT_MS = 10000;
const FAILED = "We couldn't send the email right now. Please try again.";

const { smtp } = env;
const useSmtp = Boolean(smtp.host && smtp.user && smtp.pass);
const emailEnabled = useSmtp || Boolean(env.resendApiKey);

// Created once and reused; on serverless it lives as long as the instance.
const transport = useSmtp
  ? nodemailer.createTransport({
      host: smtp.host,
      port: smtp.port,
      secure: smtp.port === 465,
      auth: { user: smtp.user, pass: smtp.pass },
      connectionTimeout: TIMEOUT_MS,
      greetingTimeout: TIMEOUT_MS,
      socketTimeout: TIMEOUT_MS,
    })
  : null;

/**
 * Send through SMTP.
 * @param {{ to: string, subject: string, text: string, html?: string }} message
 */
async function sendSmtp({ to, subject, text, html }) {
  try {
    await transport.sendMail({ from: env.emailFrom || `Event Expenses <${smtp.user}>`, to, subject, text, html });
  } catch (err) {
    console.error('[email] SMTP failed:', err.response || err.message);
    throw new HttpError(502, FAILED);
  }
}

/**
 * Send through Resend's REST API.
 * @param {{ to: string, subject: string, text: string, html?: string }} message
 */
async function sendResend({ to, subject, text, html }) {
  let res;
  try {
    res = await fetch(RESEND_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.resendApiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: env.emailFrom || 'Event Expenses <onboarding@resend.dev>',
        to: [to],
        subject,
        text,
        ...(html ? { html } : {}),
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    console.error('[email] request failed:', err.message);
    throw new HttpError(502, FAILED);
  }

  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    console.error(`[email] Resend ${res.status}:`, detail.slice(0, 500));
    throw new HttpError(502, FAILED);
  }
}

/**
 * Send one email, or log it when no provider is configured.
 * @param {{ to: string, subject: string, text: string, html?: string }} message
 * @returns {Promise<void>}
 */
async function sendEmail(message) {
  if (useSmtp) return sendSmtp(message);
  if (env.resendApiKey) return sendResend(message);
  console.log(`[email] (not sent: no SMTP or RESEND_API_KEY) to=${message.to} subject="${message.subject}"`);
}

module.exports = { sendEmail, emailEnabled };
