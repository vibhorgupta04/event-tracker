/**
 * Expenses (all routes require a session and only touch the user's own data):
 *
 *   GET    /events/:eventId/expenses          ?personId=&category=   list, newest first
 *   POST   /events/:eventId/expenses          add one (JSON or multipart with a `bill` file)
 *   GET    /expenses/:id                      one expense
 *   PATCH  /expenses/:id                      edit (JSON or multipart); `removeBill=true` drops the bill
 *   DELETE /expenses/:id                      delete it and its bill file
 *   GET    /expenses/:id/bill                 stream the bill file (needs the bearer token)
 *
 * Body fields: title, amount, category, paidBy (a person id of the event),
 * date, notes. Amounts are positive, at most 100,000,000 and kept to the
 * cent. An unknown category is filed as `uncategorised`. When a bill is
 * replaced or removed the old file is deleted only after the database update
 * succeeds, so a failed update never loses the bill that was there.
 */
const express = require('express');
const Expense = require('../models/Expense');
const { requireAuth } = require('../middleware/auth');
const { uploadBill, removeUpload, uploadPath } = require('../middleware/upload');
const { loadOwnedEvent } = require('./events');
const { normaliseCategory, CATEGORY_KEYS } = require('../utils/categories');
const { cleanAmount, cleanText, cleanDate, assertId } = require('../utils/validate');
const { badRequest, notFound } = require('../utils/httpError');

const router = express.Router();
// Mounted at /, so auth is attached per route (unknown URLs still answer 404, not 401).

/**
 * Load an expense owned by the current user or throw 404.
 * @param {import('express').Request} req
 * @returns {Promise<import('mongoose').Document>}
 */
async function loadOwnedExpense(req) {
  assertId(req.params.id, 'expense id');
  const expense = await Expense.findOne({ _id: req.params.id, owner: req.user._id });
  if (!expense) throw notFound('Expense not found');
  return expense;
}

/**
 * Throw 400 unless `personId` is a person of `event`.
 * @param {import('mongoose').Document} event
 * @param {string} personId
 */
function assertPerson(event, personId) {
  if (!personId) throw badRequest('Choose who paid');
  assertId(personId, 'person id');
  if (!event.people.id(personId)) throw badRequest('That person is not part of this event');
}

/** Bill metadata from multer's `req.file`, or undefined. */
function billFromFile(file) {
  if (!file) return undefined;
  return { filename: file.filename, originalName: file.originalname, mimeType: file.mimetype, size: file.size };
}

/** GET /events/:eventId/expenses — optional filters by person and category. */
router.get('/events/:eventId/expenses', requireAuth, async (req, res) => {
  const event = await loadOwnedEvent(req, req.params.eventId);
  const filter = { event: event._id };

  if (req.query.personId) {
    assertId(req.query.personId, 'person id');
    filter.paidBy = req.query.personId;
  }
  if (req.query.category) {
    if (!CATEGORY_KEYS.includes(req.query.category)) throw badRequest('Unknown category');
    filter.category = req.query.category;
  }

  const expenses = await Expense.find(filter).sort({ date: -1, createdAt: -1 });
  res.json({ expenses: expenses.map((e) => e.toPublic()) });
});

/** POST /events/:eventId/expenses — create, with an optional bill. */
router.post('/events/:eventId/expenses', requireAuth, uploadBill, async (req, res) => {
  const event = await loadOwnedEvent(req, req.params.eventId);
  const body = req.body || {};
  assertPerson(event, body.paidBy);

  const expense = await Expense.create({
    event: event._id,
    owner: req.user._id,
    title: cleanText(body.title, { field: 'Title', max: 100, required: true }),
    amount: cleanAmount(body.amount),
    category: normaliseCategory(body.category),
    paidBy: body.paidBy,
    date: cleanDate(body.date, new Date()),
    notes: cleanText(body.notes, { field: 'Notes', max: 1000 }),
    bill: billFromFile(req.file) || null,
  });

  res.status(201).json({ expense: expense.toPublic() });
});

/** GET /expenses/:id — one expense. */
router.get('/expenses/:id', requireAuth, async (req, res) => {
  const expense = await loadOwnedExpense(req);
  res.json({ expense: expense.toPublic() });
});

/** PATCH /expenses/:id — partial update; a new file replaces the old bill. */
router.patch('/expenses/:id', requireAuth, uploadBill, async (req, res) => {
  const expense = await loadOwnedExpense(req);
  const body = req.body || {};

  if (body.title !== undefined) expense.title = cleanText(body.title, { field: 'Title', max: 100, required: true });
  if (body.amount !== undefined) expense.amount = cleanAmount(body.amount);
  if (body.category !== undefined) expense.category = normaliseCategory(body.category);
  if (body.date !== undefined) expense.date = cleanDate(body.date, expense.date);
  if (body.notes !== undefined) expense.notes = cleanText(body.notes, { field: 'Notes', max: 1000 });
  if (body.paidBy !== undefined) {
    const event = await loadOwnedEvent(req, expense.event.toString());
    assertPerson(event, body.paidBy);
    expense.paidBy = body.paidBy;
  }

  const oldBill = expense.bill?.filename;
  if (req.file) expense.bill = billFromFile(req.file);
  else if (body.removeBill === 'true' || body.removeBill === true) expense.bill = null;

  await expense.save();
  if (oldBill && oldBill !== expense.bill?.filename) await removeUpload(oldBill);

  res.json({ expense: expense.toPublic() });
});

/** DELETE /expenses/:id — delete the expense and its bill. */
router.delete('/expenses/:id', requireAuth, async (req, res) => {
  const expense = await loadOwnedExpense(req);
  const bill = expense.bill?.filename;
  await expense.deleteOne();
  await removeUpload(bill);
  res.status(204).end();
});

/** GET /expenses/:id/bill — the bill file, only for its owner. */
router.get('/expenses/:id/bill', requireAuth, async (req, res) => {
  const expense = await loadOwnedExpense(req);
  if (!expense.bill) throw notFound('This expense has no bill');

  res.type(expense.bill.mimeType);
  res.set('Cache-Control', 'private, max-age=3600');
  res.sendFile(uploadPath(expense.bill.filename), (err) => {
    if (err && !res.headersSent) res.status(404).json({ error: 'Bill file is missing' });
  });
});

module.exports = router;
