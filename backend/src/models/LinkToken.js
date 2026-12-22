/**
 * LinkToken (a one-time link emailed to someone):
 *
 *   Backs the two "click the link in your email" steps:
 *
 *     signup   verifies a new account's email. Carries the pending account
 *              (`signup`: name, mobile, password hash), so the account is only
 *              created once the link is opened and an unverified sign-up never
 *              holds an email or mobile number.
 *     reset    lets someone who forgot their password choose a new one.
 *
 *   One pending link per email and purpose; asking again replaces it. Only a
 *   hash of the token is stored, so a leaked database does not leak live
 *   links. MongoDB deletes the document itself once `expiresAt` passes (TTL
 *   index), and a link is deleted the moment it is used.
 */
const mongoose = require('mongoose');

const linkTokenSchema = new mongoose.Schema(
  {
    tokenHash: { type: String, required: true, unique: true },
    purpose: { type: String, enum: ['signup', 'reset'], required: true },
    email: { type: String, required: true },
    signup: {
      type: new mongoose.Schema({ name: String, phone: String, passwordHash: String }, { _id: false }),
      default: null,
    },
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
  },
  { timestamps: true }
);

linkTokenSchema.index({ email: 1, purpose: 1 }, { unique: true });

/** How long each kind of link works, in minutes. */
linkTokenSchema.statics.TTL_MINUTES = { signup: 24 * 60, reset: 60 };
/** Minimum seconds between two links of one kind for the same email. */
linkTokenSchema.statics.RESEND_SECONDS = 30;

module.exports = mongoose.model('LinkToken', linkTokenSchema);
