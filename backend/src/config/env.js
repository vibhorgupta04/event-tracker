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
  publicUrl: (process.env.PUBLIC_URL || `http://localhost:${process.env.PORT || 4000}`).replace(/\/$/, ''),
});

module.exports = env;
