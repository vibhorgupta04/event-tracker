/**
 * Event:
 *
 *   Something that costs money (a wedding, a trip, a party) and the people
 *   who spend on it. People are plain names kept inside the event; they do
 *   not need an account. There is no splitting: the app only answers "how
 *   much did each person spend" and "what did the event cost in total".
 *
 *   Only the owner can see or change an event and its expenses.
 */
const mongoose = require('mongoose');

const personSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
    phone: { type: String, trim: true, maxlength: 20, default: '' },
  },
  { timestamps: true }
);

const eventSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    description: { type: String, trim: true, maxlength: 500, default: '' },
    date: { type: Date, default: Date.now },
    people: { type: [personSchema], default: [] },
  },
  { timestamps: true }
);

/**
 * Shape sent to the app. `stats` (total, count) is attached by the route
 * when it has been computed.
 * @param {{ total?: number, count?: number }} [stats]
 * @returns {object}
 */
eventSchema.methods.toPublic = function toPublic(stats) {
  return {
    id: this._id.toString(),
    name: this.name,
    description: this.description,
    date: this.date,
    people: this.people.map((p) => ({ id: p._id.toString(), name: p.name, phone: p.phone })),
    total: stats?.total ?? 0,
    expenseCount: stats?.count ?? 0,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

module.exports = mongoose.model('Event', eventSchema);
