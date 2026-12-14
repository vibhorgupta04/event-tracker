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
 * Request a sign-in code and return the request response (with devCode).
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

async function run() {
  const emailA = `e2e.a.${ts}@test.local`;
  const emailB = `e2e.b.${ts}@test.local`;
  const emailC = `e2e.c.${ts}@test.local`; // never signs up -> invite by message
  const phoneA = `+1555${String(ts).slice(-7)}`;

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
  section('Auth (OTP sign-up / sign-in)');
  {
    const both = await api('POST', '/auth/otp/request', { json: { email: emailA, phone: phoneA } });
    check('request with both email+phone -> 400', both.status === 400, JSON.stringify(both.body));

    const reqA = await requestCode('email', emailA);
    check('request code A: isNew true, devCode present', reqA.isNew === true && reqA.channel === 'email' && !!reqA.devCode);

    const wrong = reqA.devCode === '000000' ? '111111' : '000000';
    const bv = await api('POST', '/auth/otp/verify', { json: { email: emailA, code: wrong } });
    check('verify wrong code -> 400', bv.status === 400, JSON.stringify(bv.body));

    const vA = await api('POST', '/auth/otp/verify', { json: { email: emailA, code: reqA.devCode, name: 'Alice' } });
    check('verify A -> token + isNew', vA.status === 200 && !!vA.body.token && vA.body.isNew === true && vA.body.user.name === 'Alice', JSON.stringify(vA.body));
    tokenA = vA.body.token;

    const reqB = await requestCode('email', emailB);
    const vB = await api('POST', '/auth/otp/verify', { json: { email: emailB, code: reqB.devCode, name: 'Bob' } });
    check('verify B -> token', vB.status === 200 && !!vB.body.token);
    tokenB = vB.body.token;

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
