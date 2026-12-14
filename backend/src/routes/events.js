/**
 * Events and their people (all routes require a session). The owner sees and
 * changes everything; a member (someone who accepted an invite, see
 * routes/invites.js) can read an event, add expenses, suggest someone to
 * invite (the owner approves it) and leave the event. Anything else answers 404.
 *
 *   GET    /events                                 my events + events I joined, newest first, with total + count
 *   POST   /events                                 { name, description?, date? }   people join by invite only
 *   GET    /events/:id                             event + summary (total, by person, by category)   owner, member
 *   PATCH  /events/:id                             { name?, description?, date? }
 *   DELETE /events/:id                             event, all its expenses and their bill files
 *
 *   GET    /events/:id/image                       stream the group photo (needs the bearer token)   owner, member
 *   PATCH  /events/:id/image                       multipart `image` file, replaces any existing photo
 *   DELETE /events/:id/image                       remove the group photo
 *
 *   POST   /events/:id/invite-link                 create (or return) the shareable invite link's token
 *   DELETE /events/:id/invite-link                 revoke the invite link
 *   POST   /events/join                            { token }   join the event the link points to
 *
 *   POST   /events/:id/invites                     { phone | email }  owner invites; a member suggests (status proposed)
 *   POST   /events/:id/invites/:inviteId/approve   owner turns a member's suggestion into a live invite
 *   DELETE /events/:id/invites/:inviteId           owner cancels any open invite; a member cancels their own suggestion
 *   PATCH  /events/:id/people/:personId            { name }           rename a person
 *   DELETE /events/:id/people/:personId            refused (409) while they have expenses
 *   POST   /events/:id/leave                        a member leaves; their past spending stays in the event
 *
 * Invite link: anyone signed in who opens the link (and has an account) is
 * added as one of the event's people via POST /events/join, exactly like
 * accepting an emailed invite. The owner can revoke the link at any time,
 * which invalidates every copy already shared.
 *
 * Inviting: the phone/email is looked up. If an account has it, the invite
 * shows up in that person's app (`invite.delivery = "app"`). If not, a
 * message saying someone invited them is sent (`"message"`) and the invite
 * waits until they sign up. An invited person is NOT in the event's people
 * until they accept (routes/invites.js adds them then): until that, the
 * owner only sees them in the separate `invites` list of the event response.
 * Sending is rate limited because it can message arbitrary numbers.
 *
 * The owner is always one of the event's people (added automatically) so they can
 * log their own expenses; they cannot remove themselves.
 *
 * Expenses of an event are under routes/expenses.js.
 */
const crypto = require('crypto');
const express = require('express');
const { rateLimit } = require('express-rate-limit');
const Event = require('../models/Event');
const Expense = require('../models/Expense');
const Invite = require('../models/Invite');
const User = require('../models/User');
const { requireAuth } = require('../middleware/auth');
const { uploadImage, removeUpload, uploadPath } = require('../middleware/upload');
const { eventStats, eventSummary } = require('../utils/summary');
const { areBlocked } = require('./relations');
const { sendInviteMessage } = require('../utils/notify');
const { cleanText, cleanDate, cleanEmail, cleanPhone, assertId } = require('../utils/validate');
const { badRequest, notFound, HttpError } = require('../utils/httpError');

const router = express.Router();
router.use(requireAuth);

const MAX_PEOPLE = 200;

const inviteLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many invites, try again in a while' },
  // Only requests that would send an invite count; renames are free.
  skip: (req) => !req.body?.email && !req.body?.phone,
});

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
 * Make sure the owner is one of the event's people (linked to their account),
 * so they can log their own expenses. New events get it at creation; older
 * events get it the first time the owner opens them.
 * @param {import('mongoose').Document} event
 * @param {import('mongoose').Document} user  the owner
 */
async function ensureOwnerPerson(event, user) {
  if (event.people.some((p) => p.user?.equals(user._id))) return;
  event.people.push({ name: (user.name || 'Me').slice(0, 60), email: user.email || '', phone: user.phone || '', user: user._id });
  await event.save();
}

/**
 * Load an event the current user owns or has joined, or throw 404.
 * Exported for routes/expenses.js.
 * @param {import('express').Request} req
 * @param {string} id
 * @returns {Promise<import('mongoose').Document>}
 */
async function loadAccessibleEvent(req, id) {
  assertId(id, 'event id');
  const event = await Event.findOne({
    _id: id,
    $or: [{ owner: req.user._id }, { 'people.user': req.user._id }],
  });
  if (!event) throw notFound('Event not found');
  return event;
}

/**
 * Validate one person's fields (a phone or email here is only stored; sending
 * an invite is a separate step, see readContact).
 * @param {{ name?: string }} input
 * @param {boolean} partial  true for PATCH (fields optional)
 */
function cleanPerson(input = {}, partial = false) {
  const out = {};
  if (!partial || input.name !== undefined) out.name = cleanText(input.name, { field: 'Name', max: 60, required: true });
  return out;
}

/**
 * Read the optional invite target from a body: `{ email }` or `{ phone }`.
 * @param {{ email?: string, phone?: string }} body
 * @returns {{ field: 'email'|'phone', value: string }|null}  null when neither is given
 */
function readContact(body = {}) {
  const hasEmail = Boolean(String(body.email || '').trim());
  const hasPhone = Boolean(String(body.phone || '').trim());
  if (hasEmail && hasPhone) throw badRequest('Provide either an email or a mobile number, not both');
  if (hasEmail) return { field: 'email', value: cleanEmail(body.email) };
  if (hasPhone) return { field: 'phone', value: cleanPhone(body.phone) };
  return null;
}

/**
 * Refuse an invite that makes no sense: to yourself, to someone already in
 * the event, or a repeat of one that is still open.
 * @param {import('express').Request} req
 * @param {import('mongoose').Document} event
 * @param {{ field: string, value: string }} contact
 * @returns {Promise<import('mongoose').Document|null>}  the account that owns the contact, if any
 */
async function assertInvitable(req, event, contact) {
  if (req.user[contact.field] === contact.value) throw badRequest("That's your own account");

  const invitee = await User.findOne({ [contact.field]: contact.value });
  const alreadyIn = invitee && (event.owner.equals(invitee._id) || event.people.some((p) => p.user?.equals(invitee._id)));
  if (alreadyIn) throw new HttpError(409, 'That person is already part of this event');
  if (invitee && (await areBlocked(req.user._id, invitee._id))) {
    throw new HttpError(409, 'You can’t invite this person while a block is in place');
  }

  const open = await Invite.exists({
    event: event._id,
    status: { $in: ['proposed', 'pending', 'accepted'] },
    [contact.field]: contact.value,
  });
  if (open) throw new HttpError(409, 'An invite for this person is already open');
  return invitee;
}

/**
 * Record the invite and, when nobody has an account for the contact yet,
 * message them.
 * @param {import('express').Request} req
 * @param {import('mongoose').Document} event
 * @param {{ field: 'email'|'phone', value: string }} contact
 * @param {import('mongoose').Document|null} invitee  account found by assertInvitable
 * @returns {Promise<{ delivery: 'app'|'message', to: string }>}
 */
async function createInvite(req, event, contact, invitee) {
  await Invite.create({
    event: event._id,
    invitedBy: req.user._id,
    [contact.field]: contact.value,
  });
  if (!invitee) {
    await sendInviteMessage(contact.field, contact.value, { inviter: req.user.name, eventName: event.name });
  }
  return { delivery: invitee ? 'app' : 'message', to: contact.value };
}

/**
 * Answer with an event and its fresh summary, as seen by the current user.
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('mongoose').Document} event
 * @param {number} [status]
 * @param {object} [extra]  more fields for the body, e.g. `{ invite }`
 */
async function sendEventWithSummary(req, res, event, status = 200, extra = {}) {
  const summary = await eventSummary(event);
  const isOwner = event.owner.equals(req.user._id);

  // The owner sees every open invite (including members' suggestions to approve);
  // a member sees only the suggestions they themselves made.
  const query = isOwner
    ? { event: event._id, status: { $in: ['proposed', 'pending', 'declined'] } }
    : { event: event._id, invitedBy: req.user._id, status: { $in: ['proposed', 'pending', 'declined'] } };
  const rows = await Invite.find(query).sort({ createdAt: -1 });

  // Name whoever suggested each proposed invite, so the owner knows who to thank.
  const proposerIds = rows.filter((r) => r.status === 'proposed').map((r) => r.invitedBy);
  const proposers = proposerIds.length ? await User.find({ _id: { $in: proposerIds } }, { name: 1 }).lean() : [];
  const nameById = new Map(proposers.map((u) => [u._id.toString(), u.name]));

  const invites = rows.map((r) => ({
    id: r._id.toString(),
    email: r.email || null,
    phone: r.phone || null,
    status: r.status,
    createdAt: r.createdAt,
    ...(r.status === 'proposed' ? { suggestedBy: nameById.get(r.invitedBy.toString()) || 'A member' } : {}),
  }));

  res.status(status).json({ event: event.toPublic(summary, { userId: req.user._id }), summary, invites, ...extra });
}

/** GET /events — mine and the ones I joined, with totals in one aggregation, not N queries. */
router.get('/', async (req, res) => {
  const events = await Event.find({
    $or: [{ owner: req.user._id }, { 'people.user': req.user._id }],
  }).sort({ date: -1, createdAt: -1 });
  const stats = await eventStats(events.map((e) => e._id));
  res.json({ events: events.map((e) => e.toPublic(stats[e._id.toString()], { userId: req.user._id })) });
});

/** POST /events — create an event; people are added later, by invite. */
router.post('/', async (req, res) => {
  const body = req.body || {};
  const event = await Event.create({
    owner: req.user._id,
    name: cleanText(body.name, { field: 'Event name', max: 80, required: true }),
    description: cleanText(body.description, { field: 'Description', max: 500 }),
    date: cleanDate(body.date, new Date()),
  });
  await ensureOwnerPerson(event, req.user);

  await sendEventWithSummary(req, res, event, 201);
});

/** GET /events/:id — one event and its breakdown (owner or member). */
router.get('/:id', async (req, res) => {
  const event = await loadAccessibleEvent(req, req.params.id);
  if (event.owner.equals(req.user._id)) await ensureOwnerPerson(event, req.user);
  await sendEventWithSummary(req, res, event);
});

/** PATCH /events/:id — edit the event's own fields. */
router.patch('/:id', async (req, res) => {
  const event = await loadOwnedEvent(req, req.params.id);
  const body = req.body || {};
  if (body.name !== undefined) event.name = cleanText(body.name, { field: 'Event name', max: 80, required: true });
  if (body.description !== undefined) event.description = cleanText(body.description, { field: 'Description', max: 500 });
  if (body.date !== undefined) event.date = cleanDate(body.date, event.date);
  await event.save();
  await sendEventWithSummary(req, res, event);
});

/** DELETE /events/:id — remove the event with all its expenses, bills and invites. */
router.delete('/:id', async (req, res) => {
  const event = await loadOwnedEvent(req, req.params.id);
  const bills = await Expense.find({ event: event._id, bill: { $ne: null } }, { 'bill.filename': 1 }).lean();

  await Expense.deleteMany({ event: event._id });
  await Invite.deleteMany({ event: event._id });
  await event.deleteOne();
  await Promise.all(bills.map((e) => removeUpload(e.bill.filename)));
  await removeUpload(event.image?.filename);

  res.status(204).end();
});

/** Image metadata from multer's `req.file`, or null. */
function imageFromFile(file) {
  if (!file) return null;
  return { filename: file.filename, originalName: file.originalname, mimeType: file.mimetype, size: file.size };
}

/** GET /events/:id/image — the group photo (owner or member). */
router.get('/:id/image', async (req, res) => {
  const event = await loadAccessibleEvent(req, req.params.id);
  if (!event.image) throw notFound('This event has no photo');

  res.type(event.image.mimeType);
  res.set('Cache-Control', 'private, max-age=3600');
  res.sendFile(uploadPath(event.image.filename), (err) => {
    if (err && !res.headersSent) res.status(404).json({ error: 'Photo file is missing' });
  });
});

/** PATCH /events/:id/image — set or replace the group photo. */
router.patch('/:id/image', uploadImage, async (req, res) => {
  const event = await loadOwnedEvent(req, req.params.id);
  if (!req.file) throw badRequest('Choose a photo to upload');

  const oldFile = event.image?.filename;
  event.image = imageFromFile(req.file);
  await event.save();
  if (oldFile && oldFile !== event.image.filename) await removeUpload(oldFile);

  await sendEventWithSummary(req, res, event);
});

/** DELETE /events/:id/image — remove the group photo. */
router.delete('/:id/image', async (req, res) => {
  const event = await loadOwnedEvent(req, req.params.id);
  const oldFile = event.image?.filename;
  event.image = null;
  await event.save();
  await removeUpload(oldFile);

  await sendEventWithSummary(req, res, event);
});

/** POST /events/:id/invite-link — create the link's token if absent, then return the event. */
router.post('/:id/invite-link', async (req, res) => {
  const event = await loadOwnedEvent(req, req.params.id);
  if (!event.joinToken) {
    event.joinToken = crypto.randomBytes(12).toString('base64url');
    await event.save();
  }
  await sendEventWithSummary(req, res, event);
});

/** DELETE /events/:id/invite-link — revoke the link so shared copies stop working. */
router.delete('/:id/invite-link', async (req, res) => {
  const event = await loadOwnedEvent(req, req.params.id);
  event.joinToken = null;
  await event.save();
  await sendEventWithSummary(req, res, event);
});

/** POST /events/join — join the event an invite link points to. */
router.post('/join', async (req, res) => {
  const token = String(req.body?.token || '').trim();
  if (!token) throw badRequest('This invite link is missing its code');

  const event = await Event.findOne({ joinToken: token });
  if (!event) throw notFound('This invite link is no longer valid');

  // Already in? Treat as success so a second tap just opens the event.
  if (event.owner.equals(req.user._id) || event.people.some((p) => p.user?.equals(req.user._id))) {
    return res.json({ eventId: event._id.toString(), alreadyMember: true });
  }
  if (await areBlocked(req.user._id, event.owner)) throw new HttpError(409, 'You can’t join this event while a block is in place');
  if (event.people.length >= MAX_PEOPLE) throw badRequest(`This event already has ${MAX_PEOPLE} people`);

  event.people.push({
    name: (req.user.name || req.user.email || req.user.phone || 'Guest').slice(0, 60),
    email: req.user.email || '',
    phone: req.user.phone || '',
    user: req.user._id,
  });
  await event.save();

  // Settle any pending emailed invite to the same person so it does not linger.
  const mine = [req.user.email && { email: req.user.email }, req.user.phone && { phone: req.user.phone }].filter(Boolean);
  if (mine.length) {
    await Invite.updateMany(
      { event: event._id, status: 'pending', $or: mine },
      { status: 'accepted', personId: event.people[event.people.length - 1]._id },
    );
  }

  res.json({ eventId: event._id.toString() });
});

/**
 * POST /events/:id/invites — the owner invites someone straight away; a member
 * only suggests the contact (status `proposed`) for the owner to approve. In
 * both cases the invitee is not contacted until the invite is `pending`.
 */
router.post('/:id/invites', inviteLimiter, async (req, res) => {
  const event = await loadAccessibleEvent(req, req.params.id);
  const isOwner = event.owner.equals(req.user._id);

  const contact = readContact(req.body);
  if (!contact) throw badRequest('Enter their mobile number or email to invite them');
  const openCount = await Invite.countDocuments({ event: event._id, status: { $in: ['proposed', 'pending'] } });
  if (event.people.length + openCount >= MAX_PEOPLE) throw badRequest(`An event can have at most ${MAX_PEOPLE} people`);

  const invitee = await assertInvitable(req, event, contact);
  // An old declined invite to the same contact is replaced by this one.
  await Invite.deleteMany({ event: event._id, status: 'declined', [contact.field]: contact.value });

  if (!isOwner) {
    // A member can only suggest; nobody is contacted until the owner approves.
    await Invite.create({ event: event._id, invitedBy: req.user._id, status: 'proposed', [contact.field]: contact.value });
    return sendEventWithSummary(req, res, event, 201, { invite: { delivery: 'proposed', to: contact.value } });
  }

  const invite = await createInvite(req, event, contact, invitee);
  await sendEventWithSummary(req, res, event, 201, { invite });
});

/** POST /events/:id/invites/:inviteId/approve — owner turns a member's suggestion into a live invite. */
router.post('/:id/invites/:inviteId/approve', async (req, res) => {
  const event = await loadOwnedEvent(req, req.params.id);
  assertId(req.params.inviteId, 'invite id');
  const invite = await Invite.findOne({ _id: req.params.inviteId, event: event._id, status: 'proposed' });
  if (!invite) throw notFound('Suggestion not found');

  // Re-check: the person may have joined or a block may have appeared since.
  const contact = invite.email ? { field: 'email', value: invite.email } : { field: 'phone', value: invite.phone };
  const invitee = await User.findOne({ [contact.field]: contact.value });
  const alreadyIn = invitee && (event.owner.equals(invitee._id) || event.people.some((p) => p.user?.equals(invitee._id)));
  if (alreadyIn) {
    await invite.deleteOne();
    throw new HttpError(409, 'That person is already part of this event');
  }
  if (invitee && (await areBlocked(req.user._id, invitee._id))) {
    throw new HttpError(409, 'You can’t invite this person while a block is in place');
  }

  invite.status = 'pending';
  await invite.save();
  if (!invitee) await sendInviteMessage(contact.field, contact.value, { inviter: req.user.name, eventName: event.name });
  await sendEventWithSummary(req, res, event);
});

/**
 * DELETE /events/:id/invites/:inviteId — the owner withdraws any open invite or
 * rejects a suggestion; a member may cancel a suggestion they made themselves.
 */
router.delete('/:id/invites/:inviteId', async (req, res) => {
  const event = await loadAccessibleEvent(req, req.params.id);
  assertId(req.params.inviteId, 'invite id');
  const isOwner = event.owner.equals(req.user._id);
  const filter = isOwner
    ? { _id: req.params.inviteId, event: event._id, status: { $in: ['proposed', 'pending', 'declined'] } }
    : { _id: req.params.inviteId, event: event._id, invitedBy: req.user._id, status: 'proposed' };
  const gone = await Invite.findOneAndDelete(filter);
  if (!gone) throw notFound('Invite not found');
  await sendEventWithSummary(req, res, event);
});

/** PATCH /events/:id/people/:personId — rename a person. */
router.patch('/:id/people/:personId', async (req, res) => {
  const event = await loadOwnedEvent(req, req.params.id);
  assertId(req.params.personId, 'person id');
  const person = event.people.id(req.params.personId);
  if (!person) throw notFound('Person not found');

  Object.assign(person, cleanPerson(req.body, true));
  await event.save();
  await sendEventWithSummary(req, res, event);
});

/** DELETE /events/:id/people/:personId — only people with no expenses; also ends their access. */
router.delete('/:id/people/:personId', async (req, res) => {
  const event = await loadOwnedEvent(req, req.params.id);
  assertId(req.params.personId, 'person id');
  const person = event.people.id(req.params.personId);
  if (!person) throw notFound('Person not found');
  if (person.user?.equals(req.user._id)) throw new HttpError(409, "That's you. You can't remove yourself from your own event.");

  const used = await Expense.countDocuments({ event: event._id, paidBy: person._id });
  if (used > 0) {
    throw new HttpError(409, `${person.name} has ${used} expense${used === 1 ? '' : 's'}. Delete or reassign them first.`);
  }

  person.deleteOne();
  await event.save();
  await Invite.deleteMany({ event: event._id, personId: person._id });
  await sendEventWithSummary(req, res, event);
});

/**
 * POST /events/:id/leave — a member removes themselves from the event. If they
 * have logged spending it stays in the event's history (their account link is
 * dropped, so their access ends and the event leaves their list); otherwise the
 * person record is removed outright. The owner cannot leave their own event.
 */
router.post('/:id/leave', async (req, res) => {
  const event = await loadAccessibleEvent(req, req.params.id);
  if (event.owner.equals(req.user._id)) throw badRequest('You own this event. Delete it instead of leaving.');

  const person = event.people.find((p) => p.user?.equals(req.user._id));
  if (!person) throw notFound('You are not part of this event');

  const used = await Expense.countDocuments({ event: event._id, paidBy: person._id });
  if (used > 0) person.user = null; // keep their spending in the group's history
  else person.deleteOne();
  await event.save();

  // Drop any suggestions they had waiting for approval.
  await Invite.deleteMany({ event: event._id, invitedBy: req.user._id, status: 'proposed' });

  res.status(204).end();
});

module.exports = router;
module.exports.loadOwnedEvent = loadOwnedEvent;
module.exports.loadAccessibleEvent = loadAccessibleEvent;
