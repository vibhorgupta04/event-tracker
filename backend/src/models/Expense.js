/**
 * Expense:
 *
 *   One payment made by one person of an event. `paidBy` is the id of a
 *   person inside the event's `people` array (not a User). A bill photo or
 *   PDF can be attached; the file lives in storage (never served statically,
 *   see middleware/upload.js) and only its metadata is stored here.
 */
const mongoose = require('mongoose');
const { CATEGORY_KEYS, DEFAULT_CATEGORY } = require('../utils/categories');
const env = require('../config/env');

const billSchema = new mongoose.Schema(
  {
    filename: { type: String, required: true }, // stored name (disk or Blob)
    originalName: { type: String, default: '' },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true },
  },
  { _id: false }
);

const expenseSchema = new mongoose.Schema(
  {
    event: { type: mongoose.Schema.Types.ObjectId, ref: 'Event', required: true, index: true },
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 100 },
    amount: { type: Number, required: true, min: 0.01 },
    category: { type: String, enum: CATEGORY_KEYS, default: DEFAULT_CATEGORY },
    paidBy: { type: mongoose.Schema.Types.ObjectId, required: true },
    date: { type: Date, default: Date.now },
    notes: { type: String, trim: true, maxlength: 1000, default: '' },
    bill: { type: billSchema, default: null },
  },
  { timestamps: true }
);

// Lists are always read newest first within one event.
expenseSchema.index({ event: 1, date: -1 });

/**
 * Shape sent to the app; `bill.url` is an absolute link the app can open.
 * @returns {object}
 */
expenseSchema.methods.toPublic = function toPublic() {
  return {
    id: this._id.toString(),
    eventId: this.event.toString(),
    title: this.title,
    amount: this.amount,
    category: this.category,
    paidBy: this.paidBy.toString(),
    date: this.date,
    notes: this.notes,
    bill: this.bill
      ? {
          // Served by GET /expenses/:id/bill, which checks the bearer token.
          url: `${env.publicUrl}/expenses/${this._id}/bill`,
          name: this.bill.originalName,
          mimeType: this.bill.mimeType,
          size: this.bill.size,
        }
      : null,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

module.exports = mongoose.model('Expense', expenseSchema);
