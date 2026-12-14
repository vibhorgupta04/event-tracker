/**
 * Friendship:
 *
 *   A connection between two accounts, pending until the other side accepts.
 *   The pair is stored as `userA`/`userB` ordered by id (userA < userB) with a
 *   unique index, so there is at most one row per pair regardless of who asked;
 *   `requester` records who sent the request (it points at whichever of the two
 *   initiated it). status: pending -> accepted.
 *
 *   Blocking (models/Block.js) removes any friendship or request between the
 *   two, and the relations routes refuse new requests while a block stands.
 */
const mongoose = require('mongoose');

const friendshipSchema = new mongoose.Schema(
  {
    userA: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    userB: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    requester: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    status: { type: String, enum: ['pending', 'accepted'], default: 'pending', index: true },
  },
  { timestamps: true }
);

friendshipSchema.index({ userA: 1, userB: 1 }, { unique: true });

module.exports = mongoose.model('Friendship', friendshipSchema);
