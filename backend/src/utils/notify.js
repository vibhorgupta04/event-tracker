/**
 * Messages to people who may not have an account yet:
 *
 *   sendInviteMessage(channel, to, { inviter, eventName })
 *
 * Delivery: like one-time codes (utils/otp.js) there is no SMS or email
 * provider wired in yet, so this only logs the message. To go live, send
 * `text` from here with your provider (Twilio, MSG91, SES, SMTP...).
 */

/**
 * Tell someone without an account that they were invited.
 * @param {'email'|'phone'} channel
 * @param {string} to  normalised email or mobile number
 * @param {{ inviter: string, eventName: string }} info
 * @returns {Promise<string>}  the text that was sent
 */
async function sendInviteMessage(channel, to, { inviter, eventName }) {
  const text =
    `${inviter || 'Someone'} invited you to join "${eventName}" on Event Expense Tracker. ` +
    `Sign up with this ${channel === 'email' ? 'email' : 'mobile number'} to see and accept the invite.`;
  console.log(`[invite] ${channel} ${to} -> ${text}`);
  return text;
}

module.exports = { sendInviteMessage };
