/**
 * Environment config:
 *
 *   Loads `.env` once and exposes a frozen, typed view of every setting the
 *   API reads. Anything required that is missing stops the process at boot
 *   instead of failing later on the first request that needs it.
 */
require('dotenv').config({ quiet: true });

/**
 * Read a required variable or exit with a clear message.
 * @param {string} name  variable name
 * @returns {string}
 */
function required(name) {
  const value = process.env[name];
  if (!value) {
    console.error(`[env] Missing required environment variable: ${name}`);
    process.exit(1);
  }
  return value;
}

const env = Object.freeze({
  port: Number(process.env.PORT) || 4000,
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd: process.env.NODE_ENV === 'production',
  mongoUri: required('MONGODB_URI'),
  jwtSecret: required('JWT_SECRET'),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '30d',
  publicUrl: publicUrl().replace(/\/$/, ''),
  // The web app's address, used for the links in emails (verify email, reset
  // password). Local dev falls back to Expo's web port; production needs it set.
  appUrl: (process.env.APP_URL || (process.env.NODE_ENV === 'production' ? '' : 'http://localhost:8081')).replace(/\/$/, ''),
  // Email via SMTP (wins when set) or Resend; with neither, emails are only
  // logged (local dev). See utils/email.js.
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT) || 465,
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
  },
  resendApiKey: process.env.RESEND_API_KEY || '',
  // Empty means each provider's default sender (see utils/email.js).
  emailFrom: process.env.EMAIL_FROM || '',
});

/**
 * The API's own base URL, used to build absolute links such as bill URLs.
 * PUBLIC_URL wins; on Vercel the production domain is used if it is unset.
 * @returns {string}
 */
function publicUrl() {
  if (process.env.PUBLIC_URL) return process.env.PUBLIC_URL;
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  return `http://localhost:${process.env.PORT || 4000}`;
}

module.exports = env;
