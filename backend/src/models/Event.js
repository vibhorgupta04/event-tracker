/**
 * Event:
 *
 *   Something that costs money (a wedding, a trip, a party) and the people
 *   who spend on it. People start as plain names kept inside the event. A
 *   person can be linked to a real account (`user`) once that account
 *   accepts an invite (models/Invite.js); linked people can then view the
 *   event and add expenses, nothing more. There is no splitting: the app
 *   only answers "how much did each person spend" and "what did the event
 *   cost in total".
 *
 *   The owner sees and changes everything.
 */
const mongoose = require('mongoose');

const personSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
    phone: { type: String, trim: true, maxlength: 20, default: '' },
    email: { type: String, trim: true, lowercase: true, maxlength: 120, default: '' },
    // Set when the invited account accepts; this is what grants access.
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
  },
  { timestamps: true }
);

// A stored group photo, mirroring an expense's bill (routes/events.js streams it).
const imageSchema = new mongoose.Schema(
  {
    filename: { type: String, required: true },
    originalName: { type: String, default: '' },
    mimeType: { type: String, required: true },
    size: { type: Number, default: 0 },
  },
  { _id: false }
);

const eventSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    description: { type: String, trim: true, maxlength: 500, default: '' },
    date: { type: Date, default: Date.now },
    people: { type: [personSchema], default: [] },
    // The event's group photo, or null. Set via PATCH /events/:id/image.
    image: { type: imageSchema, default: null },
    // Secret in the shareable invite link; null until the owner creates one,
    // cleared to revoke it. Anyone signed in who has the link can join.
    joinToken: { type: String, default: null, index: true, sparse: true },
  },
  { timestamps: true }
);

/**
 * Shape sent to the app. `stats` (total, count) is attached by the route
 * when it has been computed. `viewer` says who is looking: the owner also
 * gets contact details; members only see names.
 * @param {{ total?: number, count?: number }} [stats]
 * @param {{ userId?: any }} [viewer]
 * @returns {object}
 */
eventSchema.methods.toPublic = function toPublic(stats, viewer = {}) {
  const isOwner = !viewer.userId || this.owner.equals(viewer.userId);
  return {
    id: this._id.toString(),
    name: this.name,
    description: this.description,
    date: this.date,
    role: isOwner ? 'owner' : 'member',
    // Whether a photo exists; the bytes come from GET /events/:id/image. The
    // client cache-busts with updatedAt when the photo changes.
    hasImage: Boolean(this.image),
    // Only the owner gets the invite-link secret (used to build the share link).
    ...(isOwner ? { joinToken: this.joinToken || null } : {}),
    people: this.people.map((p) => ({
      id: p._id.toString(),
      name: p.name,
      joined: Boolean(p.user),
      you: Boolean(viewer.userId && p.user?.equals(viewer.userId)),
      // The owner also gets each person's contact and linked account id, to
      // manage them and their relationship from the member settings screen.
      ...(isOwner ? { phone: p.phone, email: p.email, userId: p.user ? p.user.toString() : null } : {}),
    })),
    total: stats?.total ?? 0,
    expenseCount: stats?.count ?? 0,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

module.exports = mongoose.model('Event', eventSchema);
