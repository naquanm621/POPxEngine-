# PopEngine (POPxEngine)

An operations toolkit for pop-up event creators: check guests in at the door,
work out what a New York City park event needs before applying for permits,
and hand inspectors a signed binder they can verify on the spot.

## Features

- **Guest check-in**: guests enter a name and an email or phone number and get
  a door pass with a random claim ID. A live count updates per event.
- **Permit planner**: search NYC Parks permit areas by borough (the "Parks
  Permit Areas" dataset on NYC Open Data),
  then build a **permit packet**: special-event permit, lead time, insurance
  minimums, and sound, structure and vending permits, each marked ok, warning,
  required or blocked, with links to the official NYC portals.
- **Inspector vault**: sign the event and permit details with HMAC-SHA256. An
  inspector can verify that the binder came from PopEngine and hasn't been
  edited. The screen has a "tamper" button that shows a changed binder failing.
- **City map**: a 3D Mapbox view (NYC, Chicago, LA) with the live check-in count.
- **Duplicate-submission guard**: the event onboarding API processes each
  unique event once, even if the same request arrives twice at the same time.

## Stack

| Part | Tech |
| --- | --- |
| API | Node.js 20+, Express 5 (ES modules) |
| Frontend | React 19, Vite, Tailwind CSS 4, react-map-gl + Mapbox GL |
| Data | NYC Open Data (Socrata) for parks; Redis (optional) for the idempotency locks |
| Tests | Vitest + Supertest (55 tests) |

```
index.js                    starts the server, serves the built frontend
api/index.js                Vercel serverless entry (same API)
server-setup.js             builds the app from environment variables
app.js                      builds the API (dependencies passed in, for tests)
routes/                     checkin, onboarding, permits
services/
  idempotencyService.js     run-once logic with locks
  idempotencyStore.js       Redis store (SET NX + Lua) and an in-memory store
  nycParksService.js        NYC Open Data park search
  permitRules.js            the rules and thresholds, in one place
  permitPacketService.js    builds the permit packet
  receiptsVaultService.js   canonical JSON + HMAC signing and verification
web/src/                    React app (one component per screen)
tests/                      API and idempotency tests
```

## Design decisions

**PopEngine prepares permits; it doesn't file them.** An earlier version took
the organizer's city account password, filled a form on a government site
with a headless browser, and reported a made-up reference number as a
successful filing. That's a security risk (collecting someone's government
login) and not something an app should claim. The packet does the useful part
honestly: it shows what's needed and what's missing, then links to the real portal.

**Signed with HMAC, not a plain hash.** A plain SHA-256 hash proves nothing,
because anyone who edits the binder can recompute the hash of their edited
version. HMAC mixes in a secret only the server knows (`VAULT_SECRET`), so only
the server can produce a valid signature. Payloads are serialized as
canonical JSON (keys sorted) so the same data always gets the same
signature, and signatures are compared in constant time. The signature proves
the binder is unchanged. It doesn't prove the city approved anything, so
permit statuses are stored exactly as the organizer entered them.

**User input never becomes query text.** The borough must be one of `M`, `B`,
`Q`, `X` or `R`; anything else is rejected before a request is made. The old
version pasted the raw value into the SoQL `$where` clause.

**Idempotency without a race.** The guard takes a lock with one atomic
operation (Redis `SET NX EX`), so two identical submissions can't both win.
Completing and releasing are owner-only (Lua scripts compare the lock token),
so a worker whose lock expired can't overwrite the worker that took over. The
same logic runs on an in-memory store when `REDIS_URL` isn't set.

**Rules live in one file.** `services/permitRules.js` holds every threshold
(attendance, lead time, insurance). They're a simplified planning model, not
legal advice; the city decides what an event needs.

## Run it

Needs Node.js 20+.

```bash
npm install
cp .env.example .env        # optional for local use
npm run build               # build the frontend
npm start                   # http://localhost:3001
```

For development, run the API and the Vite dev server (which proxies `/api`):

```bash
npm run dev                 # API on :3001, restarts on changes
npm run dev:web             # frontend on :5173
```

| Variable | Needed | Purpose |
| --- | --- | --- |
| `VAULT_SECRET` | In production | Signs inspector binders. Without it, local runs use a random secret, and binders stop verifying after a restart. |
| `REDIS_URL` | No | Shares idempotency locks across servers. Without it, locks are in memory. |
| `VITE_MAPBOX_TOKEN` | No | Public Mapbox token for the 3D map (read at build time). |

## Deploy on Vercel

`vercel.json` builds the frontend into `web/dist` and sends every `/api/*`
request to one serverless function (`api/index.js`), which runs the same
Express app as `npm start`.

1. In Vercel, import the repository (or connect it under **Settings → Git**).
2. Under **Settings → Environment Variables**, add `VAULT_SECRET` (and
   optionally `VITE_MAPBOX_TOKEN`, `REDIS_URL`).
3. Deploy. Check `/api/health`, which should return `{"status":"ok"}`.

On Vercel, check-in counts and idempotency locks are per function instance
unless `REDIS_URL` is set.

## Tests

```bash
npm test
```

They cover check-in validation, duplicate and concurrent submissions, lock
expiry, the injection attempt on the park search, NYC Open Data outages,
permit packet rules, and binder forgery and tampering.

## Limitations

- Check-in counts and idempotency locks are in memory unless Redis is
  configured, so they reset on restart.
- There are no user accounts yet. The onboarding API trusts the `userId` it's given.
- The QR code on the pass is a placeholder.
