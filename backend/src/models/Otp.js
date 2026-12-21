/**
 * Otp (one-time sign-in code):
 *
 *   One pending code per identifier (an email or a phone number). Only a hash
 *   of the code is stored. MongoDB deletes the document itself once
 *   `expiresAt` passes (TTL index), and a code is burnt after MAX_ATTEMPTS
 *   wrong guesses, so it cannot be brute-forced inside its lifetime.
 *
 *   A sign-up code also carries the pending account (`signup`: name, mobile,
 *   password hash). The account is only created once the code checks out,
 *   so an unverified sign-up never holds an email or mobile number, and it
 *   disappears with the code when it expires.
 */
const mongoose = require('mongoose');

const otpSchema = new mongoose.Schema(
  {
    identifier: { type: String, required: true, unique: true },
    channel: { type: String, enum: ['email', 'phone'], required: true },
    codeHash: { type: String, required: true },
    attempts: { type: Number, default: 0 },
    signup: {
      type: new mongoose.Schema({ name: String, phone: String, passwordHash: String }, { _id: false }),
      default: null,
    },
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
  },
  { timestamps: true }
);

otpSchema.statics.MAX_ATTEMPTS = 5;
otpSchema.statics.TTL_MINUTES = 10;
/** Minimum seconds between two codes for the same identifier. */
otpSchema.statics.RESEND_SECONDS = 30;

module.exports = mongoose.model('Otp', otpSchema);
