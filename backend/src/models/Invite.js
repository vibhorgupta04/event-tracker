/**
 * Invite:
 *
 *   An offer for someone to join an event as one of its people. It targets an
 *   email or mobile number, not an account, so it works whether or not that
 *   person has signed up yet: it simply waits until an account with that
 *   email/mobile exists and looks at its invites (GET /invites).
 *
 *   status: proposed -> pending -> accepted | declined.
 *     - proposed: a member suggested this contact; it is not sent to anyone
 *       until the event owner approves it. Only the owner (and the member who
 *       suggested it) see a proposed invite.
 *     - pending: live. An owner's invite starts here directly; a member's
 *       suggestion reaches here once the owner approves. This is when the
 *       invitee is messaged / sees it in their app.
 *   Nothing is shared with the invitee until they accept; accepting adds them
 *   to the event's people, linked to their account (`Event.people[].user`),
 *   and records that person in `personId`. Until then they are not in the
 *   event at all. `invitedBy` is whoever created the invite or suggestion.
 */
const mongoose = require('mongoose');

const inviteSchema = new mongoose.Schema(
  {
    event: { type: mongoose.Schema.Types.ObjectId, ref: 'Event', required: true, index: true },
    // Filled in on accept: the person created in the event for this invite.
    personId: { type: mongoose.Schema.Types.ObjectId, default: null },
    invitedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    // Exactly one of these is set.
    email: { type: String, trim: true, lowercase: true, index: true },
    phone: { type: String, trim: true, index: true },
    status: { type: String, enum: ['proposed', 'pending', 'accepted', 'declined'], default: 'pending', index: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Invite', inviteSchema);
