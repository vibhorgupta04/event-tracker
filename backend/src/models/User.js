/**
 * User:
 *
 *   An account that signs in with a one-time code sent to either an email
 *   address or a mobile number. Both are optional on their own but at least
 *   one is always present (the one used to sign up), and each is unique
 *   across users when set: sparse indexes ignore the unset ones.
 */
const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
  {
    name: { type: String, trim: true, maxlength: 80, default: '' },
    email: { type: String, trim: true, lowercase: true, index: { unique: true, sparse: true } },
    phone: { type: String, trim: true, index: { unique: true, sparse: true } },
    // scrypt hash from utils/password.js. Missing for accounts made before
    // passwords existed; those sign in with an email code and can set one.
    passwordHash: { type: String },
    // ISO 4217 code used only for display in the app, e.g. "INR", "USD".
    currency: { type: String, trim: true, uppercase: true, maxlength: 3, default: 'INR' },
  },
  { timestamps: true }
);

/**
 * Shape sent to the app; never leaks internal fields.
 * @returns {object}
 */
userSchema.methods.toPublic = function toPublic() {
  return {
    id: this._id.toString(),
    name: this.name,
    email: this.email || null,
    phone: this.phone || null,
    hasPassword: Boolean(this.passwordHash),
    currency: this.currency,
    createdAt: this.createdAt,
  };
};

module.exports = mongoose.model('User', userSchema);
