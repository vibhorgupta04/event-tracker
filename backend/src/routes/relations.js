/**
 * Relations between accounts (all routes require a session):
 *
 *   GET    /relations                      my friends, plus incoming and outgoing requests
 *   GET    /relations/:userId              relationship with one person + the events we share
 *   POST   /relations/:userId/friend       send a friend request (or accept theirs)
 *   POST   /relations/:userId/friend/accept  accept a request they sent me
 *   DELETE /relations/:userId/friend       remove a friend, or cancel / decline a request
 *   POST   /relations/:userId/block        block them (also removes any friendship / request)
 *   DELETE /relations/:userId/block        unblock them
 *   POST   /relations/:userId/report       { reason, details? }   flag them for review
 *
 * A relationship is one of: self, friends, request_sent, request_received,
 * blocked (I blocked them), blocked_by (they blocked me), or none. A block in
 * either direction hides friend actions here and stops event invites and
 * link-joins between the two (enforced in routes/events.js).
 */
const express = require('express');
const { rateLimit } = require('express-rate-limit');
const mongoose = require('mongoose');
const Event = require('../models/Event');
const User = require('../models/User');
const Friendship = require('../models/Friendship');
const Block = require('../models/Block');
const Report = require('../models/Report');
const { requireAuth } = require('../middleware/auth');
const { assertId } = require('../utils/validate');
const { badRequest, notFound, HttpError } = require('../utils/httpError');

const router = express.Router();
router.use(requireAuth);

const writeLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 100,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many requests, try again in a while' },
});

/** Order a pair of ids so a friendship has one canonical (userA, userB). */
function orderPair(a, b) {
  return a.toString() < b.toString() ? { userA: a, userB: b } : { userA: b, userB: a };
}

/**
 * Whether a block stands in either direction between two users.
 * Exported so routes/events.js can refuse invites and joins.
 * @param {any} a
 * @param {any} b
 * @returns {Promise<boolean>}
 */
async function areBlocked(a, b) {
  return Boolean(
    await Block.exists({ $or: [{ blocker: a, blocked: b }, { blocker: b, blocked: a }] }),
  );
}

/** The friendship row for a pair, or null. */
function findFriendship(a, b) {
  const { userA, userB } = orderPair(a, b);
  return Friendship.findOne({ userA, userB });
}

/**
 * The relationship label from the current user's point of view.
 * @param {any} me
 * @param {any} other
 * @returns {Promise<string>}
 */
async function relationStatus(me, other) {
  if (me.equals(other)) return 'self';
  if (await Block.exists({ blocker: me, blocked: other })) return 'blocked';
  if (await Block.exists({ blocker: other, blocked: me })) return 'blocked_by';
  const fr = await findFriendship(me, other);
  if (!fr) return 'none';
  if (fr.status === 'accepted') return 'friends';
  return fr.requester.equals(me) ? 'request_sent' : 'request_received';
}

/** Minimal public shape of another account. */
function publicUser(u) {
  return u ? { id: u._id.toString(), name: u.name || '', email: u.email || null, phone: u.phone || null } : null;
}

/**
 * Load the target account named in :userId, or throw. Refuses the current user.
 * @param {import('express').Request} req
 * @returns {Promise<import('mongoose').Document>}
 */
async function loadOther(req) {
  assertId(req.params.userId, 'user id');
  if (req.user._id.equals(req.params.userId)) throw badRequest("That's your own account");
  const other = await User.findById(req.params.userId);
  if (!other) throw notFound('That account no longer exists');
  return other;
}

/** GET /relations — the Friends screen: friends, both request queues, and who I've blocked. */
router.get('/', async (req, res) => {
  const me = req.user._id;
  const rows = await Friendship.find({ $or: [{ userA: me }, { userB: me }] }).sort({ updatedAt: -1 });
  const blocks = await Block.find({ blocker: me }).sort({ updatedAt: -1 });

  // Load every other account referenced by a friendship or a block in one query.
  const otherIdOf = (fr) => (fr.userA.equals(me) ? fr.userB : fr.userA);
  const ids = [...rows.map(otherIdOf), ...blocks.map((b) => b.blocked)];
  const users = await User.find({ _id: { $in: ids } });
  const byId = new Map(users.map((u) => [u._id.toString(), u]));
  const shape = (fr) => ({ user: publicUser(byId.get(otherIdOf(fr).toString())), since: fr.updatedAt });

  res.json({
    friends: rows.filter((r) => r.status === 'accepted').map(shape),
    incoming: rows.filter((r) => r.status === 'pending' && !r.requester.equals(me)).map(shape),
    outgoing: rows.filter((r) => r.status === 'pending' && r.requester.equals(me)).map(shape),
    blocked: blocks.map((b) => ({ user: publicUser(byId.get(b.blocked.toString())), since: b.updatedAt })),
  });
});

/** GET /relations/:userId — status with one person and the events we both belong to. */
router.get('/:userId', async (req, res) => {
  const other = await loadOther(req);
  const status = await relationStatus(req.user._id, other._id);
  const shared = await Event.find(
    { 'people.user': { $all: [req.user._id, other._id] } },
    { name: 1, date: 1 },
  ).sort({ date: -1, createdAt: -1 });

  res.json({
    user: publicUser(other),
    status,
    sharedEvents: shared.map((e) => ({ id: e._id.toString(), name: e.name, date: e.date })),
  });
});

/** POST /relations/:userId/friend — ask to be friends, or accept their pending ask. */
router.post('/:userId/friend', writeLimiter, async (req, res) => {
  const other = await loadOther(req);
  if (await areBlocked(req.user._id, other._id)) throw new HttpError(409, 'You can’t add this person while a block is in place');

  const existing = await findFriendship(req.user._id, other._id);
  if (existing?.status === 'accepted') throw new HttpError(409, 'You are already friends');
  if (existing?.status === 'pending') {
    if (existing.requester.equals(req.user._id)) throw new HttpError(409, 'You already sent a request');
    existing.status = 'accepted'; // they asked first: this is an accept
    await existing.save();
    return res.json({ status: 'friends' });
  }

  const { userA, userB } = orderPair(req.user._id, other._id);
  await Friendship.create({ userA, userB, requester: req.user._id, status: 'pending' });
  res.status(201).json({ status: 'request_sent' });
});

/** POST /relations/:userId/friend/accept — accept a request they sent me. */
router.post('/:userId/friend/accept', async (req, res) => {
  const other = await loadOther(req);
  const fr = await findFriendship(req.user._id, other._id);
  if (!fr || fr.status !== 'pending' || fr.requester.equals(req.user._id)) {
    throw notFound('No friend request to accept');
  }
  fr.status = 'accepted';
  await fr.save();
  res.json({ status: 'friends' });
});

/** DELETE /relations/:userId/friend — unfriend, or cancel / decline a request. */
router.delete('/:userId/friend', async (req, res) => {
  const other = await loadOther(req);
  const { userA, userB } = orderPair(req.user._id, other._id);
  await Friendship.deleteOne({ userA, userB });
  res.json({ status: await relationStatus(req.user._id, other._id) });
});

/** POST /relations/:userId/block — block them and drop any friendship / request. */
router.post('/:userId/block', writeLimiter, async (req, res) => {
  const other = await loadOther(req);
  const { userA, userB } = orderPair(req.user._id, other._id);
  await Friendship.deleteOne({ userA, userB });
  await Block.updateOne(
    { blocker: req.user._id, blocked: other._id },
    { $setOnInsert: { blocker: req.user._id, blocked: other._id } },
    { upsert: true },
  );
  res.json({ status: 'blocked' });
});

/** DELETE /relations/:userId/block — remove my block of them. */
router.delete('/:userId/block', async (req, res) => {
  const other = await loadOther(req);
  await Block.deleteOne({ blocker: req.user._id, blocked: other._id });
  res.json({ status: await relationStatus(req.user._id, other._id) });
});

/** POST /relations/:userId/report — flag the account for review. */
router.post('/:userId/report', writeLimiter, async (req, res) => {
  const other = await loadOther(req);
  const reason = String(req.body?.reason || '').trim();
  if (!Report.REASONS.includes(reason)) throw badRequest('Choose why you are reporting this person');

  let event = null;
  if (req.body?.eventId) {
    assertId(req.body.eventId, 'event id');
    event = new mongoose.Types.ObjectId(req.body.eventId);
  }
  await Report.create({
    reporter: req.user._id,
    reported: other._id,
    reason,
    details: String(req.body?.details || '').trim().slice(0, 1000),
    event,
  });
  res.status(201).json({ ok: true });
});

/**
 * Delete every relation row touching a user, for account deletion.
 * @param {any} userId
 */
async function purgeRelations(userId) {
  await Friendship.deleteMany({ $or: [{ userA: userId }, { userB: userId }] });
  await Block.deleteMany({ $or: [{ blocker: userId }, { blocked: userId }] });
  await Report.deleteMany({ $or: [{ reporter: userId }, { reported: userId }] });
}

module.exports = router;
module.exports.areBlocked = areBlocked;
module.exports.purgeRelations = purgeRelations;
