/**
 * Events and their people (all routes require a session; a user only ever
 * sees their own events, anything else answers 404):
 *
 *   GET    /events                                 my events, newest first, with total + count
 *   POST   /events                                 { name, description?, date?, people?: [name] }
 *   GET    /events/:id                             event + summary (total, by person, by category)
 *   PATCH  /events/:id                             { name?, description?, date? }
 *   DELETE /events/:id                             event, all its expenses and their bill files
 *
 *   POST   /events/:id/people                      { name, phone? }   add a person
 *   PATCH  /events/:id/people/:personId            { name?, phone? }  rename / edit
 *   DELETE /events/:id/people/:personId            refused (409) while they have expenses
 *
 * Expenses of an event are under routes/expenses.js.
 */
const express = require('express');
const Event = require('../models/Event');
const Expense = require('../models/Expense');
const { requireAuth } = require('../middleware/auth');
const { removeUpload } = require('../middleware/upload');
const { eventStats, eventSummary } = require('../utils/summary');
const { cleanText, cleanDate, assertId } = require('../utils/validate');
const { badRequest, notFound, HttpError } = require('../utils/httpError');

const router = express.Router();
router.use(requireAuth);

const MAX_PEOPLE = 200;

/**
 * Load an event owned by the current user or throw 404.
 * Exported for routes/expenses.js.
 * @param {import('express').Request} req
 * @param {string} id
 * @returns {Promise<import('mongoose').Document>}
 */
async function loadOwnedEvent(req, id) {
  assertId(id, 'event id');
  const event = await Event.findOne({ _id: id, owner: req.user._id });
  if (!event) throw notFound('Event not found');
  return event;
}

/**
 * Validate one person's fields.
 * @param {{ name?: string, phone?: string }} input
 * @param {boolean} partial  true for PATCH (fields optional)
 */
function cleanPerson(input = {}, partial = false) {
  const out = {};
  if (!partial || input.name !== undefined) out.name = cleanText(input.name, { field: 'Name', max: 60, required: true });
  if (input.phone !== undefined) out.phone = cleanText(input.phone, { field: 'Phone', max: 20 });
  return out;
}

/** Answer with an event and its fresh summary. */
async function sendEventWithSummary(res, event, status = 200) {
  const summary = await eventSummary(event);
  res.status(status).json({ event: event.toPublic(summary), summary });
}

/** GET /events — list with totals in one aggregation, not N queries. */
router.get('/', async (req, res) => {
  const events = await Event.find({ owner: req.user._id }).sort({ date: -1, createdAt: -1 });
  const stats = await eventStats(events.map((e) => e._id));
  res.json({ events: events.map((e) => e.toPublic(stats[e._id.toString()])) });
});

/** POST /events — create an event, optionally with its first people. */
router.post('/', async (req, res) => {
  const body = req.body || {};
  const names = Array.isArray(body.people) ? body.people : [];
  if (names.length > MAX_PEOPLE) throw badRequest(`An event can have at most ${MAX_PEOPLE} people`);

  const event = await Event.create({
    owner: req.user._id,
    name: cleanText(body.name, { field: 'Event name', max: 80, required: true }),
    description: cleanText(body.description, { field: 'Description', max: 500 }),
    date: cleanDate(body.date, new Date()),
    people: names
      .map((n) => (typeof n === 'string' ? { name: n } : n))
      .filter((p) => p && String(p.name || '').trim())
      .map((p) => cleanPerson(p)),
  });

  await sendEventWithSummary(res, event, 201);
});

/** GET /events/:id — one event and its breakdown. */
router.get('/:id', async (req, res) => {
  const event = await loadOwnedEvent(req, req.params.id);
  await sendEventWithSummary(res, event);
});

/** PATCH /events/:id — edit the event's own fields. */
router.patch('/:id', async (req, res) => {
  const event = await loadOwnedEvent(req, req.params.id);
  const body = req.body || {};
  if (body.name !== undefined) event.name = cleanText(body.name, { field: 'Event name', max: 80, required: true });
  if (body.description !== undefined) event.description = cleanText(body.description, { field: 'Description', max: 500 });
  if (body.date !== undefined) event.date = cleanDate(body.date, event.date);
  await event.save();
  await sendEventWithSummary(res, event);
});

/** DELETE /events/:id — remove the event with all its expenses and bills. */
router.delete('/:id', async (req, res) => {
  const event = await loadOwnedEvent(req, req.params.id);
  const bills = await Expense.find({ event: event._id, bill: { $ne: null } }, { 'bill.filename': 1 }).lean();

  await Expense.deleteMany({ event: event._id });
  await event.deleteOne();
  await Promise.all(bills.map((e) => removeUpload(e.bill.filename)));

  res.status(204).end();
});

/** POST /events/:id/people — add one person. */
router.post('/:id/people', async (req, res) => {
  const event = await loadOwnedEvent(req, req.params.id);
  if (event.people.length >= MAX_PEOPLE) throw badRequest(`An event can have at most ${MAX_PEOPLE} people`);

  const person = cleanPerson(req.body);
  const duplicate = event.people.some((p) => p.name.toLowerCase() === person.name.toLowerCase());
  if (duplicate) throw new HttpError(409, `${person.name} is already in this event`);

  event.people.push(person);
  await event.save();
  await sendEventWithSummary(res, event, 201);
});

/** PATCH /events/:id/people/:personId — edit a person. */
router.patch('/:id/people/:personId', async (req, res) => {
  const event = await loadOwnedEvent(req, req.params.id);
  assertId(req.params.personId, 'person id');
  const person = event.people.id(req.params.personId);
  if (!person) throw notFound('Person not found');

  Object.assign(person, cleanPerson(req.body, true));
  await event.save();
  await sendEventWithSummary(res, event);
});

/** DELETE /events/:id/people/:personId — only people with no expenses. */
router.delete('/:id/people/:personId', async (req, res) => {
  const event = await loadOwnedEvent(req, req.params.id);
  assertId(req.params.personId, 'person id');
  const person = event.people.id(req.params.personId);
  if (!person) throw notFound('Person not found');

  const used = await Expense.countDocuments({ event: event._id, paidBy: person._id });
  if (used > 0) {
    throw new HttpError(409, `${person.name} has ${used} expense${used === 1 ? '' : 's'}. Delete or reassign them first.`);
  }

  person.deleteOne();
  await event.save();
  await sendEventWithSummary(res, event);
});

module.exports = router;
module.exports.loadOwnedEvent = loadOwnedEvent;
