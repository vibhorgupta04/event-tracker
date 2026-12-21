/**
 * The signed-in user's own account (all routes require a session):
 *
 *   GET    /me                 profile
 *   PATCH  /me                 { name?, currency? }             edit profile
 *   POST   /me/contact         { email | phone, code }          add or change email / mobile
 *   DELETE /me/contact/:field  field = email | phone            remove one (never the last)
 *   POST   /me/password        { password, currentPassword? }   set or change the password;
 *                                                               the current one is needed if set
 *   DELETE /me                 delete the account, its events, expenses, bill files, invites
 *                              and relations (friends, blocks, reports); events it only joined
 *                              stay, with that person unlinked
 *
 * Email and mobile are sign-in identifiers, so changing one needs a code sent
 * to the new address first (POST /auth/otp/request). Otherwise anyone could
 * attach someone else's number to their account.
 */
const express = require('express');
const User = require('../models/User');
const Event = require('../models/Event');
const Expense = require('../models/Expense');
const Invite = require('../models/Invite');
const { requireAuth } = require('../middleware/auth');
const { removeUpload } = require('../middleware/upload');
const { purgeRelations } = require('./relations');
const { checkOtp } = require('../utils/otp');
const { cleanEmail, cleanPhone, cleanText } = require('../utils/validate');
const { cleanPassword, hashPassword, verifyPassword } = require('../utils/password');
const { badRequest, HttpError } = require('../utils/httpError');

const router = express.Router();
router.use(requireAuth);

/** GET /me — the current user's profile. */
router.get('/', (req, res) => {
  res.json({ user: req.user.toPublic() });
});

/** PATCH /me — update name and/or display currency. */
router.patch('/', async (req, res) => {
  const { name, currency } = req.body || {};
  if (name !== undefined) req.user.name = cleanText(name, { field: 'Name', max: 80, required: true });
  if (currency !== undefined) {
    const code = String(currency).trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(code)) throw badRequest('Currency must be a 3-letter code like INR or USD');
    req.user.currency = code;
  }
  await req.user.save();
  res.json({ user: req.user.toPublic() });
});

/** POST /me/contact — set a verified email or mobile on the account. */
router.post('/contact', async (req, res) => {
  const body = req.body || {};
  if (Boolean(body.email) === Boolean(body.phone)) throw badRequest('Provide either an email or a mobile number');

  const field = body.email ? 'email' : 'phone';
  const value = field === 'email' ? cleanEmail(body.email) : cleanPhone(body.phone);

  const taken = await User.exists({ [field]: value, _id: { $ne: req.user._id } });
  if (taken) throw new HttpError(409, `That ${field === 'email' ? 'email' : 'mobile number'} is already used by another account`);

  await checkOtp(value, body.code);
  req.user[field] = value;
  await req.user.save();
  res.json({ user: req.user.toPublic() });
});

/**
 * POST /me/password — set a password, or change it. Changing one needs the
 * current password (forgot it: sign in with an email code and set a new one
 * there). A wrong current password answers 400, not 401, so the app does not
 * treat it as an expired session.
 */
router.post('/password', async (req, res) => {
  const body = req.body || {};
  const password = cleanPassword(body.password);
  if (req.user.passwordHash && !(await verifyPassword(body.currentPassword, req.user.passwordHash))) {
    throw badRequest('Your current password is incorrect');
  }
  req.user.passwordHash = await hashPassword(password);
  await req.user.save();
  res.json({ user: req.user.toPublic() });
});

/** DELETE /me/contact/:field — remove email or phone, keeping at least one. */
router.delete('/contact/:field', async (req, res) => {
  const { field } = req.params;
  if (!['email', 'phone'].includes(field)) throw badRequest('Field must be email or phone');
  const other = field === 'email' ? 'phone' : 'email';
  if (!req.user[other]) throw badRequest('You need at least one way to sign in');

  req.user[field] = undefined;
  await req.user.save();
  res.json({ user: req.user.toPublic() });
});

/** DELETE /me — permanently delete the account and everything it owns. */
router.delete('/', async (req, res) => {
  const owner = req.user._id;
  const ownedIds = (await Event.find({ owner }, { _id: 1 }).lean()).map((e) => e._id);
  // Everything I added anywhere, plus everything anyone added to my events.
  const mine = { $or: [{ owner }, { event: { $in: ownedIds } }] };
  const bills = await Expense.find({ ...mine, bill: { $ne: null } }, { 'bill.filename': 1 }).lean();

  await Expense.deleteMany(mine);
  await Invite.deleteMany({ $or: [{ event: { $in: ownedIds } }, { invitedBy: owner }] });
  await Event.deleteMany({ owner });
  await Event.updateMany({ 'people.user': owner }, { $set: { 'people.$[p].user': null } }, { arrayFilters: [{ 'p.user': owner }] });
  await purgeRelations(owner);
  await User.deleteOne({ _id: owner });
  await Promise.all(bills.map((e) => removeUpload(e.bill.filename)));

  res.status(204).end();
});

module.exports = router;
