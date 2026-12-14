/**
 * Report:
 *
 *   A record that one account (`reporter`) flagged another (`reported`), with a
 *   reason and optional free-text detail. There is no moderation UI in the app;
 *   reports are simply stored for review. The optional `event` notes where the
 *   report was raised from.
 */
const mongoose = require('mongoose');

const REASONS = ['spam', 'harassment', 'fake_account', 'inappropriate', 'other'];

const reportSchema = new mongoose.Schema(
  {
    reporter: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    reported: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    reason: { type: String, enum: REASONS, required: true },
    details: { type: String, trim: true, maxlength: 1000, default: '' },
    event: { type: mongoose.Schema.Types.ObjectId, ref: 'Event', default: null },
  },
  { timestamps: true }
);

const Report = mongoose.model('Report', reportSchema);
Report.REASONS = REASONS;
module.exports = Report;
