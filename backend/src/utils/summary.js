/**
 * Event totals:
 *
 *   eventStats(eventIds)    { [eventId]: { total, count } } for the events list
 *   eventSummary(event)     total, per-person and per-category breakdown of one event
 *
 * Totals are computed by MongoDB aggregation on every read rather than kept
 * as counters, so they can never drift from the expenses they come from.
 * Sums are rounded to the cent to hide floating-point noise.
 */
const Expense = require('../models/Expense');
const { CATEGORIES } = require('./categories');

const round2 = (n) => Math.round(n * 100) / 100;

/**
 * Total spent and number of expenses per event.
 * @param {import('mongoose').Types.ObjectId[]} eventIds
 * @returns {Promise<Record<string, { total: number, count: number }>>}
 */
async function eventStats(eventIds) {
  if (!eventIds.length) return {};
  const rows = await Expense.aggregate([
    { $match: { event: { $in: eventIds } } },
    { $group: { _id: '$event', total: { $sum: '$amount' }, count: { $sum: 1 } } },
  ]);
  return Object.fromEntries(rows.map((r) => [r._id.toString(), { total: round2(r.total), count: r.count }]));
}

/**
 * Full breakdown of one event. Every person and every used category appears,
 * people with no expenses at 0, both sorted by amount, highest first.
 * @param {import('mongoose').Document} event
 * @returns {Promise<object>}
 */
async function eventSummary(event) {
  const [result] = await Expense.aggregate([
    { $match: { event: event._id } },
    {
      $facet: {
        overall: [{ $group: { _id: null, total: { $sum: '$amount' }, count: { $sum: 1 } } }],
        byPerson: [{ $group: { _id: '$paidBy', total: { $sum: '$amount' }, count: { $sum: 1 } } }],
        byCategory: [{ $group: { _id: '$category', total: { $sum: '$amount' }, count: { $sum: 1 } } }],
      },
    },
  ]);

  const total = round2(result.overall[0]?.total || 0);
  const count = result.overall[0]?.count || 0;
  const share = (amount) => (total > 0 ? Math.round((amount / total) * 1000) / 10 : 0);

  const personTotals = new Map(result.byPerson.map((r) => [r._id.toString(), r]));
  const byPerson = event.people
    .map((p) => {
      const row = personTotals.get(p._id.toString());
      const amount = round2(row?.total || 0);
      return { personId: p._id.toString(), name: p.name, total: amount, count: row?.count || 0, percent: share(amount) };
    })
    .sort((a, b) => b.total - a.total);

  const byCategory = result.byCategory
    .map((r) => {
      const meta = CATEGORIES.find((c) => c.key === r._id) || CATEGORIES[CATEGORIES.length - 1];
      const amount = round2(r.total);
      return { category: meta.key, label: meta.label, total: amount, count: r.count, percent: share(amount) };
    })
    .sort((a, b) => b.total - a.total);

  return { total, count, byPerson, byCategory };
}

module.exports = { eventStats, eventSummary, round2 };
