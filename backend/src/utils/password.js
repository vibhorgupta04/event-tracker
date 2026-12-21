/**
 * Passwords:
 *
 *   cleanPassword(value)            validate a new password (8 to 128 characters)
 *   hashPassword(password)          salted scrypt hash, stored as "scrypt$salt$hash"
 *   verifyPassword(password, hash)  constant-time check against a stored hash
 *
 * Uses Node's built-in scrypt, so there is no native dependency to build on
 * Vercel. Only the hash is stored; the password itself is never logged.
 */
const crypto = require('crypto');
const { promisify } = require('util');
const { badRequest } = require('./httpError');

const scrypt = promisify(crypto.scrypt);
const KEY_LENGTH = 64;
const MIN_LENGTH = 8;
const MAX_LENGTH = 128;

/**
 * Validate a password someone is setting.
 * @param {string} value
 * @returns {string}
 */
function cleanPassword(value) {
  const password = typeof value === 'string' ? value : '';
  if (password.length < MIN_LENGTH) throw badRequest(`Password must be at least ${MIN_LENGTH} characters`);
  if (password.length > MAX_LENGTH) throw badRequest(`Password must be at most ${MAX_LENGTH} characters`);
  return password;
}

/**
 * Hash a password with a fresh random salt.
 * @param {string} password
 * @returns {Promise<string>}  "scrypt$<salt hex>$<hash hex>"
 */
async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = await scrypt(password, salt, KEY_LENGTH);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

/**
 * Check a password against a stored hash.
 * @param {string} password
 * @param {string} [stored]  from User.passwordHash; missing means no password set
 * @returns {Promise<boolean>}
 */
async function verifyPassword(password, stored) {
  const [scheme, saltHex, hashHex] = String(stored || '').split('$');
  if (scheme !== 'scrypt' || !saltHex || !hashHex || typeof password !== 'string') return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = await scrypt(password, Buffer.from(saltHex, 'hex'), expected.length);
  return crypto.timingSafeEqual(actual, expected);
}

module.exports = { cleanPassword, hashPassword, verifyPassword };
