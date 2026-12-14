/**
 * Block:
 *
 *   One account (`blocker`) has blocked another (`blocked`). Blocks are
 *   one-directional rows, but the app treats a block in either direction as
 *   "these two can't connect": the relations routes hide friend actions and
 *   the events routes refuse invites and link-joins between them. Unblocking
 *   deletes the blocker's own row; it does not restore a removed friendship.
 */
const mongoose = require('mongoose');

const blockSchema = new mongoose.Schema(
  {
    blocker: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    blocked: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  },
  { timestamps: true }
);

blockSchema.index({ blocker: 1, blocked: 1 }, { unique: true });

module.exports = mongoose.model('Block', blockSchema);
