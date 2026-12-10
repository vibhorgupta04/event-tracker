/**
 * Auth middleware:
 *
 *   `requireAuth` reads `Authorization: Bearer <jwt>`, verifies it, loads the
 *   user and puts it on `req.user`. Any failure (no header, bad or expired
 *   token, deleted user) answers 401, which tells the app to sign out.
 */
const jwt = require('jsonwebtoken');
const env = require('../config/env');
const User = require('../models/User');
const { unauthorized } = require('../utils/httpError');

/**
 * Issue a signed session token for a user.
 * @param {import('mongoose').Document} user
 * @returns {string}
 */
function signToken(user) {
  return jwt.sign({ sub: user._id.toString() }, env.jwtSecret, { expiresIn: env.jwtExpiresIn });
}

/**
 * Express middleware: authenticate the request or answer 401.
 */
async function requireAuth(req, _res, next) {
  const header = req.get('authorization') || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) throw unauthorized();

  let payload;
  try {
    payload = jwt.verify(token, env.jwtSecret);
  } catch {
    throw unauthorized();
  }

  const user = await User.findById(payload.sub);
  if (!user) throw unauthorized();

  req.user = user;
  next();
}

module.exports = { requireAuth, signToken };
