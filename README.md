# Event Expenses

Track what each person spends on an event and what the event costs in total.
There is no splitting: just who spent what, by person and by category.

```
backend/   Node + Express + MongoDB API (plain JavaScript)
mobile/    React Native app (Expo SDK 58, Expo Router, plain JavaScript)
```

## Features

- Create an account with full name, email, mobile number and password; the account is created once the emailed verification link is opened. Sign in with **email or mobile + password**; "Forgot password" emails a link that opens a page to choose a new password
- **Events** with their **people** (people are just names, no account needed)
- **Expenses**: amount, title, who paid, category, date, **notes** and a **bill photo** (camera or gallery)
- Per-event **total**, **spend per person** (with share bars, tap to filter) and **spend per category**
- Categories with icons: Food & Drinks, Entertainment, Transportation, Home, Life, Utilities, Shopping, Travel, Gifts, Decoration, Uncategorised
- **Account**: profile (name, currency, verified email/mobile), **appearance** (System / Light / Dark), sign out, delete account

## Run it

### Quick start: both at once

From the project root (after the one-time `.env` setup in steps 1 and 2 below):

```bash
npm run install:all     # installs root, backend and mobile dependencies
npm run dev             # starts the API and Expo together, logs prefixed [api] / [app]
```

Keys you type go to Expo (`r` reload, `a` Android…). To send one to the API
instead, prefix it: `api:rs` restarts nodemon. Ctrl+C stops both.
`npm run dev:api` or `npm run dev:app` starts just one.

### 1. Backend

```bash
cd backend
npm install
cp .env.example .env    # then fill in MONGODB_URI and JWT_SECRET
npm run dev             # http://localhost:4000, restarts on save
```

Check it: `curl http://localhost:4000/health` → `{"ok":true,"db":"up"}`

### 2. Mobile app

```bash
cd mobile
npm install
# point the app at the API. On a real phone use your computer's LAN IP, not localhost:
echo "EXPO_PUBLIC_API_URL=http://192.168.1.9:4000" > .env
npx expo start
```

Scan the QR code with Expo Go (Android) or the Camera app (iOS). Phone and
computer must be on the same Wi-Fi. If the app says it can't reach the server,
check the IP in `mobile/.env` and that Windows Firewall allows Node on port 4000.

### Email links in development

Sign-up verification and "Forgot password" email a link to the web app
(`APP_URL`, default `http://localhost:8081`). Without SMTP or Resend
configured, no email is sent: while `NODE_ENV` is not `production` the API
prints the link in its console and returns it to the app, which shows an
"Open the link" button. The 6-digit codes that remain (adding a new email or
mobile in the profile) work the same way, shown as "Dev mode code".

To go live, configure SMTP or Resend (see `backend/.env.example`), set
`APP_URL` to the deployed web app and set `NODE_ENV=production`. Mobile
numbers have no SMS provider yet; phone codes are logged only.

## Tests

An end-to-end API test drives a running server over HTTP through the whole
story — sign-in, events, expenses with a bill upload, the invite/accept/
decline flow, owner-vs-member permissions, and account deletion — and cleans
up after itself. Point it at a **throwaway/test database**, not real data:

```bash
cd backend
npm run dev            # terminal 1
npm run test:e2e       # terminal 2 (set BASE=http://host:port to target another server)
```

It exits non-zero if any assertion fails. See
[backend/test/e2e.mjs](backend/test/e2e.mjs).

## API

All routes except `/health`, `/auth/*` and `/categories` need
`Authorization: Bearer <token>`. Errors are always `{ "error": "message" }`.

| Method | Path | What it does |
| --- | --- | --- |
| POST | `/auth/signup` | `{ name, email, mobile, password }`: check the details and email a verification link (post again to resend) |
| POST | `/auth/signup/verify` | `{ token }` from the link: create the account, returns `{ token, user }` |
| POST | `/auth/login` | `{ email \| phone, password }`: sign in with a password, returns `{ token, user }` |
| POST | `/auth/password/forgot` | `{ email }`: email a reset link (404 if there is no account) |
| GET | `/auth/password/check` | `?token=`: is the reset link still good? Returns `{ email }` without using it |
| POST | `/auth/password/reset` | `{ token, password }`: set the new password and sign in, returns `{ token, user }` |
| POST | `/auth/otp/request` | `{ email \| phone }`: send a 6-digit code to prove a new email / mobile for the profile |
| GET | `/categories` | category list with icons and colours |
| GET / PATCH / DELETE | `/me` | profile; edit `{ name, currency }`; delete account and all data |
| POST | `/me/password` | `{ password, currentPassword? }`: set or change the password (current one needed if set) |
| POST | `/me/contact` | `{ email \| phone, code }`: add or change a verified sign-in method |
| DELETE | `/me/contact/:field` | remove email or phone (at least one must stay) |
| GET / POST | `/events` | list (with totals) / create `{ name, date, description, people: [names] }` |
| GET / PATCH / DELETE | `/events/:id` | event + summary (total, by person, by category) / edit / delete |
| POST | `/events/:id/invites` | invite by `{ phone \| email }` (in-app if they have an account, else messaged); they are not in the event until they accept |
| DELETE | `/events/:id/invites/:inviteId` | withdraw an invite that is pending or declined |
| PATCH / DELETE | `/events/:id/people/:personId` | rename / remove (refused while they have expenses) |
| GET | `/invites` | pending invites addressed to my email / mobile |
| POST | `/invites/:id/accept`, `/invites/:id/decline` | answer an invite; accepting adds me to the event and grants read + add-expense access |
| GET / POST | `/events/:id/expenses` | list (`?personId=&category=`) / add (JSON or multipart with `bill`) |
| GET / PATCH / DELETE | `/expenses/:id` | read / edit (`removeBill=true` drops the bill) / delete |
| GET | `/expenses/:id/bill` | the bill file (event owner and accepted members) |

Bills are JPG, PNG, WebP, HEIC or PDF up to 4 MB, stored under random names
and never served publicly: in `backend/uploads/` locally, or in a private
Vercel Blob store when `BLOB_READ_WRITE_TOKEN` is set.

### Deploying the API to Vercel

1. Create a free MongoDB Atlas M0 cluster. Under Network Access, allow
   `0.0.0.0/0` (Vercel has no fixed IPs).
2. Import the repo in Vercel and set **Root Directory** to `backend`.
   `vercel.json` routes every path to `api/index.js`.
3. Storage tab → create a **Blob** store (private) and connect it to the
   project; this adds `BLOB_READ_WRITE_TOKEN`.
4. Add environment variables: `MONGODB_URI`, `JWT_SECRET`,
   `NODE_ENV=production`, and optionally `PUBLIC_URL` (defaults to the
   project's production domain).
5. Deploy, check `https://<project>.vercel.app/health`, then set the app's
   `EXPO_PUBLIC_API_URL` to that URL.
