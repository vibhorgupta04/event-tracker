/**
 * Invites I have received (all routes require a session):
 *
 *   GET    /invites                  pending invites for my email / mobile, newest first
 *   POST   /invites/:id/accept       join the event: I am added to its people, linked to my account
 *   POST   /invites/:id/decline      say no; the owner sees "declined"
 *
 * An invite targets an email or mobile number, so it is found by the
 * account's current email/mobile, including one added after signing up
 * (POST /me/contact proves ownership with a code first). Only pending
 * invites can be answered, and only by the account that owns the contact;
 * anyone else gets 404. Accepting is what grants access to the event.
 */
const express = require('express');
const Event = require('../models/Event');
const Invite = require('../models/Invite');
const User = require('../models/User');
const { requireAuth } = require('../middleware/auth');
const { assertId } = require('../utils/validate');
const { notFound, HttpError } = require('../utils/httpError');

const router = express.Router();
router.use(requireAuth);

/**
 * Query matching invites addressed to the current user's email or mobile.
 * @param {import('express').Request} req
 * @returns {object}
 */
function addressedToMe(req) {
  const targets = [];
  if (req.user.email) targets.push({ email: req.user.email });
  if (req.user.phone) targets.push({ phone: req.user.phone });
  return { $or: targets };
}

/**
 * Load a pending invite addressed to me, or throw 404.
 * @param {import('express').Request} req
 * @returns {Promise<import('mongoose').Document>}
 */
async function loadMyPendingInvite(req) {
  assertId(req.params.id, 'invite id');
  const invite = await Invite.findOne({ _id: req.params.id, status: 'pending', ...addressedToMe(req) });
  if (!invite) throw notFound('Invite not found');
  return invite;
}

/** GET /invites — what the Invites screen lists. */
router.get('/', async (req, res) => {
  const invites = await Invite.find({ status: 'pending', ...addressedToMe(req) }).sort({ createdAt: -1 });
  const [events, inviters] = await Promise.all([
    Event.find({ _id: { $in: invites.map((i) => i.event) } }, { name: 1, date: 1 }).lean(),
    User.find({ _id: { $in: invites.map((i) => i.invitedBy) } }, { name: 1 }).lean(),
  ]);
  const eventById = new Map(events.map((e) => [e._id.toString(), e]));
  const inviterById = new Map(inviters.map((u) => [u._id.toString(), u]));

  res.json({
    invites: invites.map((i) => ({
      id: i._id.toString(),
      eventId: i.event.toString(),
      eventName: eventById.get(i.event.toString())?.name || 'An event',
      eventDate: eventById.get(i.event.toString())?.date || null,
      invitedBy: inviterById.get(i.invitedBy.toString())?.name || 'Someone',
      createdAt: i.createdAt,
    })),
  });
});

/** POST /invites/:id/accept — link my account to the person and open the event. */
router.post('/:id/accept', async (req, res) => {
  const invite = await loadMyPendingInvite(req);
  const event = await Event.findById(invite.event);
  if (!event) {
    await invite.deleteOne(); // the event was deleted meanwhile
    throw notFound('This invite is no longer valid');
  }
  if (event.owner.equals(req.user._id) || event.people.some((p) => p.user?.equals(req.user._id))) {
    throw new HttpError(409, 'You are already part of this event');
  }

  // Only now do they become one of the event's people.
  event.people.push({
    name: (req.user.name || invite.email || invite.phone).slice(0, 60),
    email: invite.email || '',
    phone: invite.phone || '',
    user: req.user._id,
  });
  await event.save();
  invite.personId = event.people[event.people.length - 1]._id;
  invite.status = 'accepted';
  await invite.save();

  res.json({ eventId: event._id.toString() });
});

/** POST /invites/:id/decline */
router.post('/:id/decline', async (req, res) => {
  const invite = await loadMyPendingInvite(req);
  invite.status = 'declined';
  await invite.save();
  res.status(204).end();
});

module.exports = router;
