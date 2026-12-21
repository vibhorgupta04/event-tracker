/**
 * Messages to people who may not have an account yet:
 *
 *   sendInviteMessage(channel, to, { inviter, eventName })
 *
 * Delivery: email goes through Resend (utils/email.js) when RESEND_API_KEY
 * is set; phone has no SMS provider yet and is only logged. Sending is
 * best-effort: a failed email is logged and the invite still stands, since
 * the invitee also sees it in the app once they sign up with that address.
 * APP_URL, when set, adds a link to the web app.
 */
const { sendEmail } = require('./email');

/**
 * Tell someone without an account that they were invited.
 * @param {'email'|'phone'} channel
 * @param {string} to  normalised email or mobile number
 * @param {{ inviter: string, eventName: string }} info
 * @returns {Promise<string>}  the text that was sent
 */
async function sendInviteMessage(channel, to, { inviter, eventName }) {
  const appUrl = (process.env.APP_URL || '').replace(/\/$/, '');
  const text =
    `${inviter || 'Someone'} invited you to join "${eventName}" on Event Expense Tracker. ` +
    `Sign up with this ${channel === 'email' ? 'email' : 'mobile number'} to see and accept the invite.` +
    (appUrl ? `\n\n${appUrl}` : '');

  if (channel !== 'email') {
    console.log(`[invite] ${channel} ${to} -> ${text}`);
    return text;
  }

  try {
    await sendEmail({ to, subject: `${inviter || 'Someone'} invited you to "${eventName}"`, text });
  } catch (err) {
    console.warn('[invite] email not sent:', err.message);
  }
  return text;
}

module.exports = { sendInviteMessage };
