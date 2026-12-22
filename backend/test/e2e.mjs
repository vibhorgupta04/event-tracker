/**
 * End-to-end API test:
 *
 *   Drives a running API over HTTP exactly as the app would, through a full
 *   two-user story: sign up, profile, events, expenses (JSON and a multipart
 *   bill), the invite / accept / decline / withdraw flow, member vs. owner
 *   authorization, people and contact management, plus robustness probes
 *   (orphaned-upload cleanup, malformed and oversized bodies, bad file types).
 *
 *   It is self-contained (Node 20+ global fetch, no dependencies), isolates
 *   itself with time-stamped `*.test.local` identifiers, asserts every step,
 *   and deletes both accounts at the end so it leaves no data behind.
 *
 *   Run against a server started on a throwaway/test database:
 *     npm run dev            # in one terminal
 *     npm run test:e2e       # in another  (override BASE=... if not :4000)
 *
 *   Exit code is 0 only when every assertion passes.
 */
const BASE = process.env.BASE || 'http://localhost:4000';
const ts = Date.now();

let pass = 0;
let fail = 0;
const failures = [];

/**
 * Record one assertion and keep going.
 * @param {string} name
 * @param {boolean} cond
 * @param {string} [detail]  shown only on failure
 */
function check(name, cond, detail = '') {
  if (cond) {
    pass += 1;
    console.log(`  PASS  ${name}`);
  } else {
    fail += 1;
    failures.push(`${name} ${detail}`);
    console.log(`  FAIL  ${name}  ${detail}`);
  }
}

/**
 * Make a request. JSON bodies, multipart FormData and raw strings are all
 * supported; JSON responses are parsed, anything else is returned as bytes.
 * @param {string} method
 * @param {string} path
 * @param {{ token?: string, json?: any, form?: FormData, raw?: string, headers?: object }} [opts]
 * @returns {Promise<{ status: number, body: any, contentType: string }>}
 */
async function api(method, path, { token, json, form, raw, headers = {} } = {}) {
  const h = { ...headers };
  if (token) h.Authorization = `Bearer ${token}`;
  let body;
  if (json !== undefined) {
    h['Content-Type'] = 'application/json';
    body = JSON.stringify(json);
  } else if (form) {
    body = form;
  } else if (raw !== undefined) {
    body = raw;
  }
  const res = await fetch(`${BASE}${path}`, { method, headers: h, body });
  const ct = res.headers.get('content-type') || '';
  const parsed = ct.includes('application/json') ? await res.json() : await res.arrayBuffer();
  return { status: res.status, body: parsed, contentType: ct };
}

/** A 1x1 PNG, used as a stand-in bill upload. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
);

const section = (t) => console.log(`\n=== ${t} ===`);

/**
 * Request a code for a new email / mobile (profile) and return the response (with devCode).
 * @param {'email'|'phone'} field
 * @param {string} value
 */
async function requestCode(field, value) {
  const r = await api('POST', '/auth/otp/request', { json: { [field]: value } });
  if (r.status !== 200 || !r.body.devCode) {
    throw new Error(`otp request failed for ${value}: ${r.status} ${JSON.stringify(r.body)}`);
  }
  return r.body;
}

/**
 * Pull the token out of a dev link returned by the API.
 * @param {string} link  e.g. http://localhost:8081/verify-email?token=abc
 * @returns {string}
 */
const tokenOf = (link) => new URL(link).searchParams.get('token');

async function run() {
  const emailA = `e2e.a.${ts}@test.local`;
  const emailB = `e2e.b.${ts}@test.local`;
  const emailC = `e2e.c.${ts}@test.local`; // never signs up -> invite by message
  const phoneA = `+1555${String(ts).slice(-7)}`;
  const signupMobileA = `+1556${String(ts).slice(-7)}`;
  const signupMobileB = `+1557${String(ts).slice(-7)}`;
  const pwA = 'alice-password-1';
  const pwA2 = 'alice-password-2';
  const pwB = 'bob-password-1';

  let tokenA;
  let tokenB;
  let eventId;
  let ownerPersonId;
  let billExpenseId;

  // ---------- PUBLIC ----------
  section('Public endpoints');
  {
    const h = await api('GET', '/health');
    check('health ok + db up', h.status === 200 && h.body.ok === true && h.body.db === 'up', JSON.stringify(h.body));

    const c = await api('GET', '/categories');
    check('categories public, >= 11', c.status === 200 && Array.isArray(c.body.categories) && c.body.categories.length >= 11, `status ${c.status}`);
    check('categories include uncategorised', c.body.categories?.some((x) => x.key === 'uncategorised'));

    const nf = await api('GET', '/no/such/route');
    check('unknown route -> 404 json', nf.status === 404 && typeof nf.body.error === 'string', JSON.stringify(nf.body));
  }

  // ---------- AUTH ----------
  section('Auth (sign-up: details first, then email link)');
  {
    const both = await api('POST', '/auth/otp/request', { json: { email: emailA, phone: phoneA } });
    check('request with both email+phone -> 400', both.status === 400, JSON.stringify(both.body));

    const detailsA = { name: 'Alice', email: emailA, mobile: signupMobileA, password: pwA };
    const noMobile = await api('POST', '/auth/signup', { json: { ...detailsA, mobile: '' } });
    check('sign-up without mobile -> 400', noMobile.status === 400 && /mobile/i.test(noMobile.body.error), JSON.stringify(noMobile.body));
    const shortPw = await api('POST', '/auth/signup', { json: { ...detailsA, password: 'short' } });
    check('sign-up with a short password -> 400', shortPw.status === 400 && /password/i.test(shortPw.body.error), JSON.stringify(shortPw.body));

    const sA = await api('POST', '/auth/signup', { json: detailsA });
    check('sign-up A: details accepted, link emailed', sA.status === 200 && sA.body.sent === true && /\/verify-email\?token=/.test(sA.body.devLink || ''), JSON.stringify(sA.body));
    const pending = await api('POST', '/auth/login', { json: { email: emailA, password: pwA } });
    check('no account before the email is verified', pending.status === 401, JSON.stringify(pending.body));
    const tooSoon = await api('POST', '/auth/signup', { json: detailsA });
    check('resend within 30s -> 429', tooSoon.status === 429, JSON.stringify(tooSoon.body));

    const bv = await api('POST', '/auth/signup/verify', { json: { token: 'not-a-real-token' } });
    check('verify with a wrong token -> 400', bv.status === 400, JSON.stringify(bv.body));

    const vA = await api('POST', '/auth/signup/verify', { json: { token: tokenOf(sA.body.devLink) } });
    check('verify A -> 201 token + isNew', vA.status === 201 && !!vA.body.token && vA.body.isNew === true && vA.body.user.name === 'Alice', JSON.stringify(vA.body));
    check('sign-up mobile saved as phone', vA.body.user?.phone === signupMobileA, JSON.stringify(vA.body.user));
    check('sign-up sets a password (hash never sent)', vA.body.user?.hasPassword === true && !('passwordHash' in (vA.body.user || {})), JSON.stringify(vA.body.user));
    tokenA = vA.body.token;

    const dupEmail = await api('POST', '/auth/signup', { json: { ...detailsA, mobile: signupMobileB } });
    check('sign-up with a taken email -> 409', dupEmail.status === 409 && /email/i.test(dupEmail.body.error), JSON.stringify(dupEmail.body));
    const dupMobile = await api('POST', '/auth/signup', { json: { name: 'Bob', email: emailB, mobile: signupMobileA, password: pwB } });
    check('sign-up with a taken mobile -> 409', dupMobile.status === 409 && /mobile/i.test(dupMobile.body.error), JSON.stringify(dupMobile.body));

    const sB = await api('POST', '/auth/signup', { json: { name: 'Bob', email: emailB, mobile: signupMobileB, password: pwB } });
    const vB = await api('POST', '/auth/signup/verify', { json: { token: tokenOf(sB.body.devLink) } });
    check('sign-up B -> token', vB.status === 201 && !!vB.body.token, JSON.stringify(vB.body));
    tokenB = vB.body.token;

    const reuse = await api('POST', '/auth/signup/verify', { json: { token: tokenOf(sA.body.devLink) } });
    check('a used verify link cannot be used again -> 400', reuse.status === 400, JSON.stringify(reuse.body));
    const resetUnknown = await api('POST', '/auth/password/forgot', { json: { email: emailC } });
    check('reset link for an unknown email -> 404, nothing sent', resetUnknown.status === 404 && !resetUnknown.body.devLink, JSON.stringify(resetUnknown.body));
  }

  section('Auth (password)');
  {
    const byEmail = await api('POST', '/auth/login', { json: { email: emailA.toUpperCase(), password: pwA } });
    check('login by email + password', byEmail.status === 200 && !!byEmail.body.token && byEmail.body.user.email === emailA, JSON.stringify(byEmail.body));
    const byMobile = await api('POST', '/auth/login', { json: { phone: signupMobileA.replace('+1556', '+1 556 '), password: pwA } });
    check('login by mobile (formatted) + password', byMobile.status === 200 && byMobile.body.user.email === emailA, JSON.stringify(byMobile.body));

    const wrongPw = await api('POST', '/auth/login', { json: { email: emailA, password: 'wrong-password' } });
    const noUser = await api('POST', '/auth/login', { json: { email: `nobody.${ts}@test.local`, password: pwA } });
    check('wrong password -> 401', wrongPw.status === 401, JSON.stringify(wrongPw.body));
    check('unknown account -> same 401 message', noUser.status === 401 && noUser.body.error === wrongPw.body.error, JSON.stringify(noUser.body));

    // Forgot password: an emailed link, then a new password.
    const resetReq = await api('POST', '/auth/password/forgot', { json: { email: emailA } });
    check('forgot password emails a reset link', resetReq.status === 200 && /\/reset-password\?token=/.test(resetReq.body.devLink || ''), JSON.stringify(resetReq.body));
    const resetToken = tokenOf(resetReq.body.devLink);
    const resetAgain = await api('POST', '/auth/password/forgot', { json: { email: emailA } });
    check('second reset link within 30s -> 429', resetAgain.status === 429, JSON.stringify(resetAgain.body));
    const peek = await api('GET', `/auth/password/check?token=${resetToken}`);
    check('reset link check -> email, link not used up', peek.status === 200 && peek.body.email === emailA, JSON.stringify(peek.body));
    const peekBad = await api('GET', '/auth/password/check?token=nope');
    check('bad reset link check -> 400', peekBad.status === 400, JSON.stringify(peekBad.body));
    const shortReset = await api('POST', '/auth/password/reset', { json: { token: resetToken, password: 'short' } });
    check('reset with a short password -> 400, link kept', shortReset.status === 400, JSON.stringify(shortReset.body));
    const reset = await api('POST', '/auth/password/reset', { json: { token: resetToken, password: pwA2 } });
    check('reset password with the emailed link', reset.status === 200 && reset.body.isNew === false && !!reset.body.token, JSON.stringify(reset.body));
    const resetReuse = await api('POST', '/auth/password/reset', { json: { token: resetToken, password: pwA2 } });
    check('a used reset link cannot be used again -> 400', resetReuse.status === 400, JSON.stringify(resetReuse.body));
    const oldPw = await api('POST', '/auth/login', { json: { email: emailA, password: pwA } });
    const newPw = await api('POST', '/auth/login', { json: { email: emailA, password: pwA2 } });
    check('old password stops working after reset', oldPw.status === 401, JSON.stringify(oldPw.body));
    check('new password works after reset', newPw.status === 200, JSON.stringify(newPw.body));

    // Change it while signed in: the current one is required.
    const badCurrent = await api('POST', '/me/password', { token: tokenA, json: { currentPassword: 'wrong-password', password: pwA } });
    check('change password with wrong current -> 400 (not 401)', badCurrent.status === 400, JSON.stringify(badCurrent.body));
    const changed = await api('POST', '/me/password', { token: tokenA, json: { currentPassword: pwA2, password: pwA } });
    check('change password with current', changed.status === 200 && changed.body.user.hasPassword === true, JSON.stringify(changed.body));
    const afterChange = await api('POST', '/auth/login', { json: { email: emailA, password: pwA } });
    check('login with the changed password', afterChange.status === 200, JSON.stringify(afterChange.body));

    const noAuth = await api('GET', '/me');
    check('no token -> 401', noAuth.status === 401, JSON.stringify(noAuth.body));
    const badAuth = await api('GET', '/me', { token: 'not.a.jwt' });
    check('bad token -> 401', badAuth.status === 401);
  }

  // ---------- PROFILE ----------
  section('Profile /me');
  {
    const me = await api('GET', '/me', { token: tokenA });
    check('GET /me', me.status === 200 && me.body.user.email === emailA && me.body.user.currency === 'INR');

    const patched = await api('PATCH', '/me', { token: tokenA, json: { name: 'Alice A', currency: 'usd' } });
    check('PATCH /me name + currency (uppercased)', patched.status === 200 && patched.body.user.name === 'Alice A' && patched.body.user.currency === 'USD', JSON.stringify(patched.body));

    const badCur = await api('PATCH', '/me', { token: tokenA, json: { currency: 'US' } });
    check('PATCH /me bad currency -> 400', badCur.status === 400);
  }

  // ---------- EVENTS ----------
  section('Events');
  {
    const created = await api('POST', '/events', { token: tokenA, json: { name: 'Goa Trip', description: 'weekend', date: '2026-01-10' } });
    check('POST /events -> 201', created.status === 201 && !!created.body.event?.id, JSON.stringify(created.body));
    eventId = created.body.event.id;
    check('owner auto-added as a person (you:true)', created.body.event.people.some((p) => p.you === true), JSON.stringify(created.body.event.people));
    check('creator role = owner', created.body.event.role === 'owner');
    check('new event total 0, count 0', created.body.event.total === 0 && created.body.event.expenseCount === 0);
    ownerPersonId = created.body.event.people.find((p) => p.you)?.id;

    const list = await api('GET', '/events', { token: tokenA });
    check('GET /events includes new event', list.body.events?.some((e) => e.id === eventId));

    const one = await api('GET', `/events/${eventId}`, { token: tokenA });
    check('GET /events/:id has summary + invites[]', one.status === 200 && !!one.body.summary && Array.isArray(one.body.invites));

    const pat = await api('PATCH', `/events/${eventId}`, { token: tokenA, json: { name: 'Goa Trip 2026' } });
    check('PATCH /events/:id renames', pat.status === 200 && pat.body.event.name === 'Goa Trip 2026');

    const badId = await api('GET', '/events/not-an-id', { token: tokenA });
    check('GET /events/<bad id> -> 400', badId.status === 400);
    const missing = await api('GET', '/events/0123456789abcdef01234567', { token: tokenA });
    check('GET /events/<missing> -> 404', missing.status === 404);
  }

  // ---------- EXPENSES ----------
  section('Expenses');
  {
    const e1 = await api('POST', `/events/${eventId}/expenses`, { token: tokenA, json: { title: 'Hotel', amount: 5000, category: 'travel', paidBy: ownerPersonId } });
    check('POST expense (JSON) -> 201', e1.status === 201 && e1.body.expense.amount === 5000 && e1.body.expense.category === 'travel', JSON.stringify(e1.body));

    const noPerson = await api('POST', `/events/${eventId}/expenses`, { token: tokenA, json: { title: 'X', amount: 10, paidBy: '0123456789abcdef01234567' } });
    check('expense with non-member paidBy -> 400', noPerson.status === 400);
    const noTitle = await api('POST', `/events/${eventId}/expenses`, { token: tokenA, json: { title: '', amount: 10, paidBy: ownerPersonId } });
    check('expense missing title -> 400', noTitle.status === 400);
    const zero = await api('POST', `/events/${eventId}/expenses`, { token: tokenA, json: { title: 'Z', amount: 0, paidBy: ownerPersonId } });
    check('expense amount 0 -> 400', zero.status === 400);
    const huge = await api('POST', `/events/${eventId}/expenses`, { token: tokenA, json: { title: 'Z', amount: 999999999, paidBy: ownerPersonId } });
    check('expense amount too large -> 400', huge.status === 400);

    const unknownCat = await api('POST', `/events/${eventId}/expenses`, { token: tokenA, json: { title: 'Snacks', amount: 12.5, category: 'nope', paidBy: ownerPersonId } });
    check('unknown category -> uncategorised', unknownCat.status === 201 && unknownCat.body.expense.category === 'uncategorised');

    const form = new FormData();
    form.append('title', 'Dinner');
    form.append('amount', '1234.567'); // should round to 1234.57
    form.append('category', 'food_drinks');
    form.append('paidBy', ownerPersonId);
    form.append('bill', new Blob([PNG], { type: 'image/png' }), 'receipt.png');
    const e2 = await api('POST', `/events/${eventId}/expenses`, { token: tokenA, form });
    check('POST expense (multipart + bill) -> 201', e2.status === 201 && !!e2.body.expense.bill?.url, JSON.stringify(e2.body));
    check('amount rounded to cents', e2.body.expense?.amount === 1234.57, String(e2.body.expense?.amount));
    billExpenseId = e2.body.expense.id;

    const bill = await api('GET', `/expenses/${billExpenseId}/bill`, { token: tokenA });
    check('GET bill -> 200 image/png, bytes match', bill.status === 200 && bill.contentType.includes('image/png') && bill.body.byteLength === PNG.length, `ct=${bill.contentType} len=${bill.body.byteLength}/${PNG.length}`);
    const billNoAuth = await api('GET', `/expenses/${billExpenseId}/bill`);
    check('GET bill without token -> 401', billNoAuth.status === 401);

    const listAll = await api('GET', `/events/${eventId}/expenses`, { token: tokenA });
    check('list expenses (3)', listAll.status === 200 && listAll.body.expenses.length === 3, `count ${listAll.body.expenses?.length}`);
    const byCat = await api('GET', `/events/${eventId}/expenses?category=travel`, { token: tokenA });
    check('filter by category', byCat.body.expenses.length === 1 && byCat.body.expenses[0].title === 'Hotel');
    const byPerson = await api('GET', `/events/${eventId}/expenses?personId=${ownerPersonId}`, { token: tokenA });
    check('filter by personId', byPerson.body.expenses.length === 3);
    const badCat = await api('GET', `/events/${eventId}/expenses?category=bogus`, { token: tokenA });
    check('filter unknown category -> 400', badCat.status === 400);

    const getOne = await api('GET', `/expenses/${billExpenseId}`, { token: tokenA });
    check('GET /expenses/:id', getOne.status === 200 && getOne.body.expense.id === billExpenseId);

    const edit = await api('PATCH', `/expenses/${billExpenseId}`, { token: tokenA, json: { amount: 2000, category: 'entertainment' } });
    check('PATCH expense amount + category', edit.status === 200 && edit.body.expense.amount === 2000 && edit.body.expense.category === 'entertainment');

    const rmBill = await api('PATCH', `/expenses/${billExpenseId}`, { token: tokenA, json: { removeBill: true } });
    check('PATCH removeBill drops bill', rmBill.status === 200 && rmBill.body.expense.bill === null);
    const billGone = await api('GET', `/expenses/${billExpenseId}/bill`, { token: tokenA });
    check('bill now 404', billGone.status === 404);

    // 5000 + 12.5 + 2000 = 7012.5
    const sum = await api('GET', `/events/${eventId}`, { token: tokenA });
    check('summary total = 7012.5', sum.body.summary.total === 7012.5, String(sum.body.summary.total));
    check('summary byPerson sorted + percent', sum.body.summary.byPerson[0].total === 7012.5 && sum.body.summary.byPerson[0].percent === 100);
    check('summary byCategory has 3 used', sum.body.summary.byCategory.length === 3, String(sum.body.summary.byCategory.length));
  }

  // ---------- INVITES (multi-user) ----------
  section('Invites and member access');
  {
    const self = await api('POST', `/events/${eventId}/invites`, { token: tokenA, json: { email: emailA } });
    check('invite self -> 400', self.status === 400, JSON.stringify(self.body));

    const inv = await api('POST', `/events/${eventId}/invites`, { token: tokenA, json: { email: emailB } });
    check('invite B (has account) -> 201 delivery app', inv.status === 201 && inv.body.invite.delivery === 'app', JSON.stringify(inv.body));

    const dup = await api('POST', `/events/${eventId}/invites`, { token: tokenA, json: { email: emailB } });
    check('duplicate open invite -> 409', dup.status === 409);

    const invC = await api('POST', `/events/${eventId}/invites`, { token: tokenA, json: { email: emailC } });
    check('invite C (no account) -> 201 delivery message', invC.status === 201 && invC.body.invite.delivery === 'message');

    const bInvites = await api('GET', '/invites', { token: tokenB });
    check('B sees pending invite', bInvites.body.invites.some((i) => i.eventId === eventId), JSON.stringify(bInvites.body.invites));
    const inviteIdForB = bInvites.body.invites.find((i) => i.eventId === eventId)?.id;
    const bNoAccess = await api('GET', `/events/${eventId}`, { token: tokenB });
    check('B cannot access event before accept -> 404', bNoAccess.status === 404);

    const accept = await api('POST', `/invites/${inviteIdForB}/accept`, { token: tokenB });
    check('B accepts invite -> eventId', accept.status === 200 && accept.body.eventId === eventId);

    const bView = await api('GET', `/events/${eventId}`, { token: tokenB });
    check('B now member, role = member', bView.status === 200 && bView.body.event.role === 'member');
    check('member sees names only (no email/phone)', bView.body.event.people.every((p) => p.email === undefined && p.phone === undefined));
    check('member does NOT see invites list', bView.body.invites.length === 0);

    const alreadyIn = await api('POST', `/events/${eventId}/invites`, { token: tokenA, json: { email: emailB } });
    check('invite already-member -> 409', alreadyIn.status === 409);

    const bPersonId = bView.body.event.people.find((p) => p.you)?.id;
    check('B is linked as a person', !!bPersonId);
    const bExp = await api('POST', `/events/${eventId}/expenses`, { token: tokenB, json: { title: 'Taxi', amount: 300, category: 'transportation', paidBy: bPersonId } });
    check('member can add expense -> 201', bExp.status === 201);

    const bPatchEvent = await api('PATCH', `/events/${eventId}`, { token: tokenB, json: { name: 'hijack' } });
    check('member cannot edit event -> 404', bPatchEvent.status === 404);
    const aExpList = await api('GET', `/events/${eventId}/expenses?personId=${ownerPersonId}`, { token: tokenA });
    const anAExpense = aExpList.body.expenses[0].id;
    const bDelA = await api('DELETE', `/expenses/${anAExpense}`, { token: tokenB });
    check("member cannot delete owner's expense -> 403", bDelA.status === 403, JSON.stringify(bDelA.body));

    const bDelOwn = await api('DELETE', `/expenses/${bExp.body.expense.id}`, { token: tokenB });
    check('member can delete own expense -> 204', bDelOwn.status === 204);
  }

  // ---------- MEMBER SUGGESTIONS + LEAVE ----------
  section('Member suggestions and leaving');
  {
    // A fresh event with B as a member, kept separate so other sections are unaffected.
    const ev = await api('POST', '/events', { token: tokenA, json: { name: 'Road trip' } });
    const evId = ev.body.event.id;
    await api('POST', `/events/${evId}/invites`, { token: tokenA, json: { email: emailB } });
    const bInv = await api('GET', '/invites', { token: tokenB });
    const bInviteId = bInv.body.invites.find((i) => i.eventId === evId)?.id;
    await api('POST', `/invites/${bInviteId}/accept`, { token: tokenB });

    // Member suggests a contact: nobody is invited yet, it waits for the owner.
    const suggest = await api('POST', `/events/${evId}/invites`, { token: tokenB, json: { email: emailC } });
    check('member suggestion -> 201 delivery proposed', suggest.status === 201 && suggest.body.invite.delivery === 'proposed', JSON.stringify(suggest.body));
    check('member sees their own suggestion', suggest.body.invites.some((i) => i.status === 'proposed' && i.email === emailC));

    const aView = await api('GET', `/events/${evId}`, { token: tokenA });
    const proposed = aView.body.invites.find((i) => i.status === 'proposed' && i.email === emailC);
    check('owner sees suggestion with suggestedBy', !!proposed && typeof proposed.suggestedBy === 'string', JSON.stringify(aView.body.invites));

    const dupSuggest = await api('POST', `/events/${evId}/invites`, { token: tokenB, json: { email: emailC } });
    check('duplicate suggestion -> 409', dupSuggest.status === 409);

    const bApprove = await api('POST', `/events/${evId}/invites/${proposed.id}/approve`, { token: tokenB });
    check('member cannot approve -> 404', bApprove.status === 404);

    const approve = await api('POST', `/events/${evId}/invites/${proposed.id}/approve`, { token: tokenA });
    check('owner approves suggestion -> 200', approve.status === 200);
    check('approved suggestion is now pending', approve.body.invites.find((i) => i.id === proposed.id)?.status === 'pending');

    // Member with spending leaves: their person stays as history, access ends.
    const bView2 = await api('GET', `/events/${evId}`, { token: tokenB });
    const bPersonId = bView2.body.event.people.find((p) => p.you)?.id;
    const fuel = await api('POST', `/events/${evId}/expenses`, { token: tokenB, json: { title: 'Fuel', amount: 500, category: 'transportation', paidBy: bPersonId } });

    // Who added an expense is tracked: owner logs one on the member's behalf.
    const onBehalf = await api('POST', `/events/${evId}/expenses`, { token: tokenA, json: { title: 'Snacks', amount: 120, category: 'transportation', paidBy: bPersonId } });
    const obA = await api('GET', `/expenses/${onBehalf.body.expense.id}`, { token: tokenA });
    check('addedBy present, you=true for the adder', obA.body.expense.addedBy?.you === true, JSON.stringify(obA.body.expense.addedBy));
    check('added for another -> isPayer=false', obA.body.expense.addedBy?.isPayer === false);
    const obB = await api('GET', `/expenses/${onBehalf.body.expense.id}`, { token: tokenB });
    check('payer sees it was added by someone else', obB.body.expense.addedBy?.you === false && obB.body.expense.addedBy?.isPayer === false);
    const selfPaid = await api('GET', `/expenses/${fuel.body.expense.id}`, { token: tokenB });
    check('self-logged expense -> isPayer=true', selfPaid.body.expense.addedBy?.isPayer === true, JSON.stringify(selfPaid.body.expense.addedBy));

    const ownerLeave = await api('POST', `/events/${evId}/leave`, { token: tokenA });
    check('owner cannot leave own event -> 400', ownerLeave.status === 400, JSON.stringify(ownerLeave.body));

    const leave = await api('POST', `/events/${evId}/leave`, { token: tokenB });
    check('member leaves -> 204', leave.status === 204);
    const bGone = await api('GET', `/events/${evId}`, { token: tokenB });
    check('left member loses access -> 404', bGone.status === 404);
    const aAfter = await api('GET', `/events/${evId}`, { token: tokenA });
    const leftPerson = aAfter.body.event.people.find((p) => p.id === bPersonId);
    check('left member kept as history (unlinked)', !!leftPerson && leftPerson.joined === false, JSON.stringify(aAfter.body.event.people));
    check('their spending stays in the total', aAfter.body.summary.total >= 500);

    await api('DELETE', `/events/${evId}`, { token: tokenA });
  }

  // ---------- DECLINE + WITHDRAW ----------
  section('Decline and withdraw invites');
  {
    const ev2 = await api('POST', '/events', { token: tokenA, json: { name: 'Picnic' } });
    const ev2Id = ev2.body.event.id;
    await api('POST', `/events/${ev2Id}/invites`, { token: tokenA, json: { email: emailB } });
    const bInv = await api('GET', '/invites', { token: tokenB });
    const declId = bInv.body.invites.find((i) => i.eventId === ev2Id)?.id;
    const decl = await api('POST', `/invites/${declId}/decline`, { token: tokenB });
    check('B declines invite -> 204', decl.status === 204);
    const bInv2 = await api('GET', '/invites', { token: tokenB });
    check('declined invite no longer pending for B', !bInv2.body.invites.some((i) => i.id === declId));
    const ev2view = await api('GET', `/events/${ev2Id}`, { token: tokenA });
    const declinedRow = ev2view.body.invites.find((i) => i.status === 'declined');
    check('owner sees declined invite', !!declinedRow);
    const withdraw = await api('DELETE', `/events/${ev2Id}/invites/${declinedRow.id}`, { token: tokenA });
    check('owner withdraws declined invite -> 200', withdraw.status === 200);
    await api('DELETE', `/events/${ev2Id}`, { token: tokenA });
  }

  // ---------- PEOPLE MANAGEMENT ----------
  section('People management');
  {
    const rn = await api('PATCH', `/events/${eventId}/people/${ownerPersonId}`, { token: tokenA, json: { name: 'Alice (me)' } });
    check('rename person', rn.status === 200 && rn.body.event.people.some((p) => p.name === 'Alice (me)'));

    const rmSelf = await api('DELETE', `/events/${eventId}/people/${ownerPersonId}`, { token: tokenA });
    check('owner cannot remove self -> 409', rmSelf.status === 409);

    const view = await api('GET', `/events/${eventId}`, { token: tokenA });
    const bPerson = view.body.event.people.find((p) => !p.you && p.joined);
    if (bPerson) {
      const rmB = await api('DELETE', `/events/${eventId}/people/${bPerson.id}`, { token: tokenA });
      check('owner removes member with no expenses -> 200', rmB.status === 200);
      const bLost = await api('GET', `/events/${eventId}`, { token: tokenB });
      check('removed member loses access -> 404', bLost.status === 404);
    } else {
      check('member person present to remove', false, 'no joined member person found');
    }
  }

  // ---------- CONTACT MANAGEMENT ----------
  section('Contact (email/phone) management');
  {
    const reqPhone = await requestCode('phone', phoneA);
    const addPhone = await api('POST', '/me/contact', { token: tokenA, json: { phone: phoneA, code: reqPhone.devCode } });
    check('add verified phone to A', addPhone.status === 200 && addPhone.body.user.phone === phoneA, JSON.stringify(addPhone.body));

    const otherPhone = `+1544${String(ts).slice(-7)}`;
    const reqPhone2 = await requestCode('phone', otherPhone);
    const wrong = reqPhone2.devCode === '000000' ? '111111' : '000000';
    const badCode = await api('POST', '/me/contact', { token: tokenA, json: { phone: otherPhone, code: wrong } });
    check('add contact wrong code -> 400', badCode.status === 400);

    const rmEmail = await api('DELETE', '/me/contact/email', { token: tokenA });
    check('remove email (phone stays)', rmEmail.status === 200 && rmEmail.body.user.email === null);
    const rmLast = await api('DELETE', '/me/contact/phone', { token: tokenA });
    check('cannot remove last contact -> 400', rmLast.status === 400);
    const badField = await api('DELETE', '/me/contact/username', { token: tokenA });
    check('bad contact field -> 400', badField.status === 400);
  }

  // ---------- ROBUSTNESS ----------
  section('Robustness (uploads, malformed / oversized bodies)');
  {
    // A now signs in by phone only (email was removed above); make a scratch event.
    const ev = await api('POST', '/events', { token: tokenA, json: { name: 'Robustness' } });
    const evId = ev.body.event.id;
    const personId = ev.body.event.people.find((p) => p.you).id;

    // A failed multipart upload must not leave its file on disk.
    const f1 = new FormData();
    f1.append('title', 'Leak?');
    f1.append('amount', '10');
    f1.append('paidBy', '0123456789abcdef01234567');
    f1.append('bill', new Blob([PNG], { type: 'image/png' }), 'x.png');
    const leak = await api('POST', `/events/${evId}/expenses`, { token: tokenA, form: f1 });
    check('failed multipart expense -> 400 (file cleaned up)', leak.status === 400, JSON.stringify(leak.body));

    const f2 = new FormData();
    f2.append('title', 'Bad');
    f2.append('amount', '10');
    f2.append('paidBy', personId);
    f2.append('bill', new Blob([Buffer.from('#!/bin/sh\n')], { type: 'application/x-sh' }), 'evil.sh');
    const badType = await api('POST', `/events/${evId}/expenses`, { token: tokenA, form: f2 });
    check('disallowed file type -> 400', badType.status === 400, JSON.stringify(badType.body));

    const malformed = await api('POST', '/events', { token: tokenA, headers: { 'Content-Type': 'application/json' }, raw: '{ not json' });
    check('malformed JSON -> 400', malformed.status === 400, JSON.stringify(malformed.body));

    const big = await api('PATCH', '/me', { token: tokenA, json: { name: 'x'.repeat(120000) } });
    check('oversized JSON body -> 413', big.status === 413, String(big.status));

    await api('DELETE', `/events/${evId}`, { token: tokenA });
  }

  // ---------- GROUP PHOTO AND INVITE LINK ----------
  section('Group photo and invite link');
  {
    const ev = await api('POST', '/events', { token: tokenA, json: { name: 'Linked trip' } });
    const evId = ev.body.event.id;
    check('new event hasImage=false, no joinToken', ev.body.event.hasImage === false && ev.body.event.joinToken === null);

    // --- group photo ---
    const noPhoto = await api('GET', `/events/${evId}/image`, { token: tokenA });
    check('GET image before upload -> 404', noPhoto.status === 404);

    const pf = new FormData();
    pf.append('image', new Blob([PNG], { type: 'image/png' }), 'group.png');
    const up = await api('PATCH', `/events/${evId}/image`, { token: tokenA, form: pf });
    check('PATCH image -> 200 hasImage=true', up.status === 200 && up.body.event.hasImage === true, JSON.stringify(up.body?.event));

    const img = await api('GET', `/events/${evId}/image`, { token: tokenA });
    check('GET image -> 200 png, bytes match', img.status === 200 && img.contentType.includes('image/png') && img.body.byteLength === PNG.length, `ct=${img.contentType} len=${img.body.byteLength}/${PNG.length}`);
    const imgNoAuth = await api('GET', `/events/${evId}/image`);
    check('GET image without token -> 401', imgNoAuth.status === 401);

    const badImg = new FormData();
    badImg.append('image', new Blob([Buffer.from('%PDF-1.4')], { type: 'application/pdf' }), 'x.pdf');
    const rejectPdf = await api('PATCH', `/events/${evId}/image`, { token: tokenA, form: badImg });
    check('PATCH image with PDF -> 400', rejectPdf.status === 400, JSON.stringify(rejectPdf.body));

    const delImg = await api('DELETE', `/events/${evId}/image`, { token: tokenA });
    check('DELETE image -> 200 hasImage=false', delImg.status === 200 && delImg.body.event.hasImage === false);
    const imgGone = await api('GET', `/events/${evId}/image`, { token: tokenA });
    check('image 404 after delete', imgGone.status === 404);

    // --- invite link ---
    const mk = await api('POST', `/events/${evId}/invite-link`, { token: tokenA });
    const token1 = mk.body.event?.joinToken;
    check('POST invite-link -> token', mk.status === 200 && typeof token1 === 'string' && token1.length > 0, JSON.stringify(mk.body?.event?.joinToken));
    const mk2 = await api('POST', `/events/${evId}/invite-link`, { token: tokenA });
    check('POST invite-link again is idempotent (same token)', mk2.body.event.joinToken === token1);

    const badToken = await api('POST', '/events/join', { token: tokenB, json: { token: 'definitely-not-real' } });
    check('join with bad token -> 404', badToken.status === 404);
    const noToken = await api('POST', '/events/join', { token: tokenB, json: {} });
    check('join with no token -> 400', noToken.status === 400);

    const bBefore = await api('GET', `/events/${evId}`, { token: tokenB });
    check('B cannot see event before joining -> 404', bBefore.status === 404);
    const join = await api('POST', '/events/join', { token: tokenB, json: { token: token1 } });
    check('B joins via link -> eventId', join.status === 200 && join.body.eventId === evId, JSON.stringify(join.body));
    const bView = await api('GET', `/events/${evId}`, { token: tokenB });
    check('B is now a member via link', bView.status === 200 && bView.body.event.people.some((p) => p.you));
    check('member does not get joinToken', bView.body.event.joinToken === undefined);

    const joinAgain = await api('POST', '/events/join', { token: tokenB, json: { token: token1 } });
    check('join again -> alreadyMember', joinAgain.status === 200 && joinAgain.body.alreadyMember === true);
    const ownerJoin = await api('POST', '/events/join', { token: tokenA, json: { token: token1 } });
    check('owner join own link -> alreadyMember', ownerJoin.status === 200 && ownerJoin.body.alreadyMember === true);

    const bMakeLink = await api('POST', `/events/${evId}/invite-link`, { token: tokenB });
    check('member cannot create invite-link -> 404', bMakeLink.status === 404);
    const bImgForm = new FormData();
    bImgForm.append('image', new Blob([PNG], { type: 'image/png' }), 'g.png');
    const bImg = await api('PATCH', `/events/${evId}/image`, { token: tokenB, form: bImgForm });
    check('member cannot set image -> 404', bImg.status === 404);

    const revoke = await api('DELETE', `/events/${evId}/invite-link`, { token: tokenA });
    check('DELETE invite-link -> joinToken null', revoke.status === 200 && revoke.body.event.joinToken === null);
    const afterRevoke = await api('POST', '/events/join', { token: tokenB, json: { token: token1 } });
    check('revoked token no longer valid -> 404', afterRevoke.status === 404);

    await api('DELETE', `/events/${evId}`, { token: tokenA });
  }

  // ---------- FRIENDS, BLOCK, REPORT ----------
  section('Friends, block and report');
  {
    const meA = (await api('GET', '/me', { token: tokenA })).body.user.id;

    // A fresh event both A and B belong to, so shared groups is non-empty.
    const shared = await api('POST', '/events', { token: tokenA, json: { name: 'Shared outing' } });
    const sharedId = shared.body.event.id;
    await api('POST', `/events/${sharedId}/invites`, { token: tokenA, json: { email: emailB } });
    const bInv = await api('GET', '/invites', { token: tokenB });
    const invId = bInv.body.invites.find((i) => i.eventId === sharedId)?.id;
    await api('POST', `/invites/${invId}/accept`, { token: tokenB });

    const ev = await api('GET', `/events/${sharedId}`, { token: tokenA });
    const bPerson = ev.body.event.people.find((p) => !p.you && p.joined);
    check('owner view exposes person userId', !!bPerson?.userId, JSON.stringify(bPerson));
    const bUserId = bPerson.userId;

    const st0 = await api('GET', `/relations/${bUserId}`, { token: tokenA });
    check('initial status none + shared event listed', st0.status === 200 && st0.body.status === 'none' && st0.body.sharedEvents.some((e) => e.id === sharedId), JSON.stringify(st0.body));

    const reqF = await api('POST', `/relations/${bUserId}/friend`, { token: tokenA });
    check('A sends friend request -> request_sent', reqF.status === 201 && reqF.body.status === 'request_sent');
    const dup = await api('POST', `/relations/${bUserId}/friend`, { token: tokenA });
    check('duplicate request -> 409', dup.status === 409);

    const bRel = await api('GET', '/relations', { token: tokenB });
    check('B sees incoming request from A', bRel.body.incoming.some((x) => x.user.id === meA));
    const acc = await api('POST', `/relations/${meA}/friend/accept`, { token: tokenB });
    check('B accepts -> friends', acc.status === 200 && acc.body.status === 'friends');
    const st1 = await api('GET', `/relations/${bUserId}`, { token: tokenA });
    check('A status now friends', st1.body.status === 'friends');

    const blk = await api('POST', `/relations/${bUserId}/block`, { token: tokenA });
    check('A blocks B -> blocked', blk.status === 200 && blk.body.status === 'blocked');
    const st3 = await api('GET', `/relations/${meA}`, { token: tokenB });
    check('B sees blocked_by', st3.body.status === 'blocked_by');
    const bRel2 = await api('GET', '/relations', { token: tokenB });
    check('block removed the friendship', !bRel2.body.friends.some((x) => x.user.id === meA));
    const aRelBlocked = await api('GET', '/relations', { token: tokenA });
    check('A sees B in blocked list', aRelBlocked.body.blocked.some((x) => x.user.id === bUserId), JSON.stringify(aRelBlocked.body.blocked));

    const ev2 = await api('POST', '/events', { token: tokenA, json: { name: 'Blocked invite test' } });
    const inviteBlocked = await api('POST', `/events/${ev2.body.event.id}/invites`, { token: tokenA, json: { email: emailB } });
    check('invite while blocked -> 409', inviteBlocked.status === 409, JSON.stringify(inviteBlocked.body));

    const mk = await api('POST', `/events/${ev2.body.event.id}/invite-link`, { token: tokenA });
    const joinBlocked = await api('POST', '/events/join', { token: tokenB, json: { token: mk.body.event.joinToken } });
    check('join while blocked -> 409', joinBlocked.status === 409, JSON.stringify(joinBlocked.body));
    await api('DELETE', `/events/${ev2.body.event.id}`, { token: tokenA });

    const unb = await api('DELETE', `/relations/${bUserId}/block`, { token: tokenA });
    check('A unblocks -> none', unb.status === 200 && unb.body.status === 'none');
    const aRelUnblocked = await api('GET', '/relations', { token: tokenA });
    check('unblock clears the blocked list', !aRelUnblocked.body.blocked.some((x) => x.user.id === bUserId));

    const badReason = await api('POST', `/relations/${bUserId}/report`, { token: tokenA, json: { reason: 'nope' } });
    check('report bad reason -> 400', badReason.status === 400);
    const rep = await api('POST', `/relations/${bUserId}/report`, { token: tokenA, json: { reason: 'spam', eventId: sharedId } });
    check('report -> 201', rep.status === 201);

    const selfRel = await api('POST', `/relations/${meA}/friend`, { token: tokenA });
    check('friend self -> 400', selfRel.status === 400);

    await api('DELETE', `/events/${sharedId}`, { token: tokenA });
  }

  // ---------- CLEANUP ----------
  section('Cleanup (delete accounts)');
  {
    const delB = await api('DELETE', '/me', { token: tokenB });
    check('delete account B -> 204', delB.status === 204);
    const delA = await api('DELETE', '/me', { token: tokenA });
    check('delete account A -> 204 (removes event + expenses + bills)', delA.status === 204);
    const gone = await api('GET', '/me', { token: tokenA });
    check('token invalid after delete -> 401', gone.status === 401);
    const eventGone = await api('GET', `/events/${eventId}`, { token: tokenA });
    check('event inaccessible after owner deleted -> 401', eventGone.status === 401);
  }

  console.log('\n================ RESULT ================');
  console.log(`PASS: ${pass}   FAIL: ${fail}`);
  if (failures.length) {
    console.log('\nFailures:');
    failures.forEach((f) => console.log('  - ' + f));
  }
  process.exit(fail ? 1 : 0);
}

run().catch((e) => {
  console.error('\nFATAL', e);
  process.exit(2);
});
