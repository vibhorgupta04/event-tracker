/**
 * Input helpers:
 *
 *   Small, dependency-free checks shared by the routes. Each one either returns
 *   a clean value or throws a 400 with a message the app can show as is.
 */
const mongoose = require('mongoose');
const { badRequest } = require('./httpError');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
// E.164-ish: optional +, 8 to 15 digits once spaces, dashes and brackets are gone.
const PHONE_RE = /^\+?\d{8,15}$/;

/** Max amount for a single expense, to catch typos like 1000000000. */
const MAX_AMOUNT = 100000000;

/**
 * Lower-case and validate an email address.
 * @param {string} value
 * @returns {string}
 */
function cleanEmail(value) {
  const email = String(value || '').trim().toLowerCase();
  if (!EMAIL_RE.test(email)) throw badRequest('Enter a valid email address');
  return email;
}

/**
 * Strip formatting from a phone number and validate it.
 * @param {string} value
 * @returns {string}  digits with an optional leading +
 */
function cleanPhone(value) {
  const phone = String(value || '').replace(/[\s\-()]/g, '');
  if (!PHONE_RE.test(phone)) throw badRequest('Enter a valid mobile number');
  return phone;
}

/**
 * Parse an amount, rounded to the cent, bounded to (0, MAX_AMOUNT].
 * @param {string|number} value
 * @returns {number}
 */
function cleanAmount(value) {
  const amount = Math.round(Number(value) * 100) / 100;
  if (!Number.isFinite(amount) || amount <= 0) throw badRequest('Amount must be greater than 0');
  if (amount > MAX_AMOUNT) throw badRequest('Amount is too large');
  return amount;
}

/**
 * Trim a string and enforce a length; empty is allowed unless `required`.
 * @param {string} value
 * @param {{ field: string, max?: number, required?: boolean }} opts
 * @returns {string}
 */
function cleanText(value, { field, max = 200, required = false }) {
  const text = value == null ? '' : String(value).trim();
  if (required && !text) throw badRequest(`${field} is required`);
  if (text.length > max) throw badRequest(`${field} must be at most ${max} characters`);
  return text;
}

/**
 * Parse a date; returns `fallback` when the value is empty.
 * @param {string|undefined} value
 * @param {Date} [fallback]
 * @returns {Date|undefined}
 */
function cleanDate(value, fallback) {
  if (value == null || value === '') return fallback;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw badRequest('Invalid date');
  return date;
}

/**
 * Throw 400 unless `id` is a valid ObjectId (avoids Mongoose CastErrors).
 * @param {string} id
 * @param {string} [what]
 */
function assertId(id, what = 'id') {
  if (!mongoose.isValidObjectId(id)) throw badRequest(`Invalid ${what}`);
}

module.exports = { cleanEmail, cleanPhone, cleanAmount, cleanText, cleanDate, assertId, MAX_AMOUNT };
