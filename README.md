# Donate & Reuse — Donation & Reuse Platform for Clothes and Household Items

A responsive web platform where **donors** list unused clothes and household items, choose a verified
**NGO / orphanage / individual beneficiary**, and schedule doorstep pickup. Organizations accept and
collect; **admins** verify organizations and monitor activity. No payments, fundraising or resale.

What's built so far:

- **Phase 1:** the monorepo, the full database schema, authentication, user profile APIs, and
  role-based dashboards.
- **Phase 2:** a redesigned UI and design system (see [DESIGN.md](DESIGN.md)); the donor profile
  and address book; NGO onboarding with an autosaving wizard; admin verification with an audit
  trail; in-app notifications; and a public directory of verified organizations.
- **Phase 3:** donations. Donors list items in a 4-step "Donate" wizard (saved as a draft), choose
  a verified NGO from ranked suggestions and send a request. The NGO accepts or declines from its
  inbox. Every status change goes through **one state machine** that writes `status_history` and
  notifies the other party. Unanswered requests expire after 5 days through a Cron Trigger.
- **Phase 4:** pickup scheduling and outcome. Either side proposes a pickup time; the other side
  confirms it, or asks to reschedule (up to 3 times). The NGO marks the donation collected and then
  distributed, and the donor rates it. There's a central notification module with in-app alerts
  (plus an email stub behind a flag), hourly jobs for reminders and missed pickups, and full history
  pages with CSV export.
- **Phase 5:** admin tools. A KPI dashboard (charts, trends, print and CSV reports), a donations
  monitor, complaints that put a donation on hold as `DISPUTED` until an admin resolves them,
  organization suspension, category management, an audit log of every admin write, and an optional
  demo dataset.

Everything runs on free tiers (Cloudflare Workers + Pages, Neon Postgres, Hyperdrive).

---

## Contents

- [Tech stack](#tech-stack)
- [Repository layout](#repository-layout)
- [Run it locally](#run-it-locally)
- [Scripts](#scripts)
- [API reference](#api-reference)
- [Security notes](#security-notes)
- [Password hashing and tuning](#password-hashing-and-tuning)
- [Database and migrations](#database-and-migrations)
- [Deployment plan (Cloudflare + Neon + Hyperdrive)](#deployment-plan-cloudflare--neon--hyperdrive)
- [Assumptions](#assumptions)
- [Assumptions (Phase 2)](#assumptions-phase-2)
- [Assumptions (Phase 3)](#assumptions-phase-3)
- [Assumptions (Phase 4)](#assumptions-phase-4)
- [Assumptions (Phase 5)](#assumptions-phase-5)
- [Phase 6 and later](#phase-6-and-later)
- Design system → [DESIGN.md](DESIGN.md)

---

## Tech stack

| Layer      | Choice                                                                   |
| ---------- | ------------------------------------------------------------------------ |
| Frontend   | React 19 + Vite + TypeScript + Tailwind CSS v4 + React Router            |
| Backend    | Hono + TypeScript on Cloudflare Workers (`wrangler dev` locally)         |
| Database   | PostgreSQL: local in dev; Neon in production through Cloudflare Hyperdrive |
| DB driver  | `pg` (node-postgres), Cloudflare's recommended driver for Hyperdrive     |
| Validation | zod (every request body)                                                 |
| Auth       | JWT (HS256) via `hono/jwt`; passwords hashed with PBKDF2-SHA256 (Web Crypto) |

## Repository layout

```
.
├── package.json            # npm workspaces + root scripts (dev, db:setup, typecheck, build)
├── db/
│   └── migrations/         # plain numbered .sql files, applied in order
├── backend/                # Cloudflare Worker (Hono)
│   ├── wrangler.jsonc      # dev config + "production" env with the Hyperdrive binding
│   ├── .env.example        # copy to .env for local dev (wrangler + scripts read it)
│   ├── scripts/            # migrate.ts, seed.ts, demo-data.ts (run with Node via tsx)
│   ├── tests/              # vitest: donation state machine against a real Postgres
│   └── src/
│       ├── index.ts        # app assembly: middleware order + route mounting
│       ├── scheduled.ts    # hourly Cron Trigger: reminders, missed pickups, expiry, rating nudges
│       ├── notifications/  # notifyEvent + templates; in-app channel, email stub
│       ├── config.ts       # env → validated, typed config
│       ├── types.ts        # bindings, auth claims, Hono context types
│       ├── db/             # pg client + repositories (users, addresses, organizations, notifications, stats)
│       ├── middleware/     # auth/requireRole, rate limits, config/db context, error handler
│       ├── routes/         # HTTP layer only: auth, users, donor, addresses, organizations, admin, notifications, public
│       ├── schemas/        # zod request schemas
│       ├── services/       # business rules (auth, addresses, organizations, verification,
│       │                   #   donationStateMachine: the only place donation status changes)
│       └── lib/            # password hashing, errors, validation helpers
├── DESIGN.md               # colours, fonts, spacing, components
└── frontend/               # React SPA
    ├── .env.example        # VITE_API_URL, VITE_SITE_URL
    ├── public/assets/      # og-image.png / .webp (social share image)
    └── src/
        ├── auth/           # AuthContext (session + expiry), route guards
        ├── components/
        │   ├── ui/         # design-system components (Button, Modal, Drawer, Tabs, Stepper, Toast…)
        │   ├── layout/     # AppShell (sidebar / bottom tabs), PublicLayout, bell, user menu
        │   └── illustrations/  # hand-made inline SVG artwork
        ├── hooks/          # useFetch, notifications context, count-up, debounce
        ├── lib/            # api client, session storage, validators
        └── pages/          # public/, donor/, ngo/, admin/, shared/
```

---

## Run it locally

Prerequisites: **Node.js 20.12+** (22 or 24 recommended) and **PostgreSQL 15+** (16 or 17 recommended;
the schema uses `UNIQUE NULLS NOT DISTINCT`, which needs 15+).

### 1. Install PostgreSQL

- **Windows**: download the installer from <https://www.postgresql.org/download/windows/>, or run
  `winget install PostgreSQL.PostgreSQL.17`. Remember the password you set for the `postgres` user.
  Add `C:\Program Files\PostgreSQL\17\bin` to your `PATH` so `psql` works.
- **macOS**: `brew install postgresql@17 && brew services start postgresql@17`
- **Ubuntu/Debian**: `sudo apt install postgresql && sudo systemctl start postgresql`

### 2. Create the database

```bash
psql -U postgres -h localhost -c "CREATE DATABASE donation_reuse;"
```

### 3. Install dependencies

```bash
npm install
```

This installs both workspaces (`backend`, `frontend`) from the repository root.

### 4. Configure environment files

```bash
# macOS / Linux / Git Bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

```powershell
# Windows PowerShell
Copy-Item backend/.env.example backend/.env
Copy-Item frontend/.env.example frontend/.env
```

Then edit **`backend/.env`**:

- `DATABASE_URL`: set the user/password for your local Postgres.
- `JWT_SECRET`: a long random string. Generate one with
  `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`
- `ADMIN_EMAIL` / `ADMIN_PASSWORD`: credentials for the first admin account, which the seed creates.
- `DEMO_PASSWORD` (optional): if set to 8 or more characters, the seed also creates fictional demo
  data. That's 6 organizations (3 verified, 2 pending, 1 rejected) in Bengaluru, Mysuru, Hyderabad,
  Chennai and Pune, plus 2 donors with addresses, all sharing this password. Their emails are in
  `backend/scripts/demo-data.ts`, for example `demo.neemtree@example.org` and
  `demo.donor.kavya@example.com`. Leave it empty to skip demo data.

`.env` files are git-ignored. Only the `.env.example` files are committed.

### 5. Run migrations and seed

```bash
npm run db:setup      # = npm run db:migrate && npm run db:seed
```

Both scripts are idempotent. Migrations run once each, and the seed leaves existing rows alone.

### 6. Start both apps

```bash
npm run dev
```

| App      | URL                          |
| -------- | ---------------------------- |
| Frontend | http://localhost:5173        |
| API      | http://localhost:8787        |
| Health   | http://localhost:8787/health |

Sign up as a donor or NGO from the UI, or log in as the seeded admin.

---

## Scripts

Run from the repository root:

| Script                | What it does                                                  |
| --------------------- | ------------------------------------------------------------- |
| `npm run dev`         | Runs the API (`wrangler dev`, :8787) and web (`vite`, :5173) together |
| `npm run db:migrate`  | Applies new files from `db/migrations/`                        |
| `npm run db:seed`     | Creates the admin, item categories and (with `DEMO_PASSWORD`) demo NGOs and donors |
| `npm run db:setup`    | Migrate, then seed                                             |
| `npm run typecheck`   | Type-checks backend (worker, scripts, tests) and frontend      |
| `npm run db:demo`     | Loads the optional demo dataset (~300 donations over 12 weeks across 10 cities). `npm run db:demo -- wipe` removes it again |
| `npm test`            | Runs the backend vitest suite (state machine) against the local database in `backend/.env`. Run `npm run db:setup` first; tests create and delete their own users |
| `npm run build`       | Production build of the frontend into `frontend/dist`          |

---

## API reference

All bodies are JSON. Authenticated routes need `Authorization: Bearer <token>`.

| Method | Path                 | Auth            | Description                                         |
| ------ | -------------------- | --------------- | --------------------------------------------------- |
| GET    | `/health`            | –               | Liveness plus DB check (`200` ok, `503` DB down)    |
| POST   | `/auth/register`     | – (rate-limited) | Register a **donor** or **ngo**. Admin cannot self-register |
| POST   | `/auth/login`        | – (rate-limited) | Returns `{ token, expiresAt, user }`               |
| GET    | `/users/me`          | any role        | Current user plus profile (organization / donor profile) |
| PUT    | `/users/me`          | any role        | Update `name`, `phone`; change password with `currentPassword` + `newPassword` |
| GET    | `/dashboards/:role`  | that role only  | Placeholder that shows `requireRole` in action      |

### Phase 2 endpoints

Write routes (POST/PUT/PATCH/DELETE) are rate-limited per user (default 60 per minute).

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/categories` | public | Active item categories as a tree |
| GET | `/stats/public` | public | `{ verifiedOrganizations, donors, cities, itemsDonated }` for the landing page |
| GET / PUT | `/donor/profile` | donor | `{ name?, phone?, defaultAddressId? }`; the response includes the default address |
| GET | `/addresses` | donor | Own addresses, default first |
| POST | `/addresses` | donor | `{ label: Home\|Work\|Other, line1, landmark?, city, pincode, lat?, lng?, isDefault? }`. The first address becomes the default; 10 at most |
| PUT | `/addresses/:id` | donor (owner) | Replace all fields |
| PATCH | `/addresses/:id/default` | donor (owner) | Make it the only default (in a transaction) |
| DELETE | `/addresses/:id` | donor (owner) | `409 ADDRESS_IN_USE` if an active donation uses it; archived (not deleted) if only finished donations do; a new default is chosen automatically |
| POST | `/organizations` | ngo | Create my organization (status `pending`, `submitted_at` = now). `409` if one exists |
| GET / PUT | `/organizations/me` | ngo | My full profile. PUT replaces it and returns `{ organization, reopened }`. Editing a rejected profile resubmits it; changing the name or Darpan ID of a verified one puts it back to pending |
| GET | `/organizations` | public | Verified, non-suspended organizations only. Filters: `city` (home or service city), `type`, `category` (matches parent and child categories), `search`, `page`, `pageSize` (50 max) |
| GET | `/organizations/:id` | public | Safe public fields only: no phone, registration number, document link, contact person or street address |
| GET | `/admin/organizations` | admin | Queue with `status` (default `pending`, oldest first), `city`, `type`, `search` and pagination; includes per-status `counts` |
| GET | `/admin/organizations/:id` | admin | Full private profile, account details and the `verification_log` history |
| PATCH | `/admin/organizations/:id/verify` | admin | `{ decision: approve\|reject\|revoke, reason }`. `reason` (10+ characters) is required for reject and revoke. Allowed moves: approve and reject only from pending, revoke only from verified. Runs in one transaction with the log entry and an NGO notification |
| GET | `/admin/stats` | admin | Organization counts by status, donors, NGO accounts without a profile |
| GET | `/notifications` | any | `?page&pageSize&unread=true`, newest first; includes `unreadCount` |
| PATCH | `/notifications/:id/read` | owner | `404` if it isn't yours |
| PATCH | `/notifications/read-all` | any | Marks all of your notifications read |
| POST | `/users/me/phone/send-otp` | any | Sends a 6-digit code to the account's mobile. Returns `{ sentTo (masked), expiresInSeconds, resendInSeconds, devCode? }`, where `devCode` appears only in local dev mode |
| POST | `/users/me/phone/verify` | any | `{ code }`; on success returns the user with `phoneVerified: true` |

### Phase 3 endpoints: donations

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| POST | `/donations` | donor | Create a `DRAFT`: `{ items: [{ categoryId, quantity (1–500), condition: new\|like_new\|good\|fair, notes? }], pickupAddressId?, preferredNote? }`. 1–20 item rows, no two rows with the same category + condition, active categories only, and the address must be your own |
| GET | `/donations` | donor | Own donations, newest change first. `?status=&page=&pageSize=`; includes per-status `counts` |
| GET | `/donations/:id` | donor (owner) | Items, pickup address, the organization's **public** fields, `history` (status timeline), `requests` (each NGO it was sent to) and `actions` (what you can do next) |
| PUT | `/donations/:id` | donor (owner) | Replace a draft (same body as POST). `409 NOT_DRAFT` once it has been sent |
| DELETE | `/donations/:id` | donor (owner) | Delete a draft. `409 NOT_DRAFT` otherwise (cancel instead) |
| POST | `/donations/:id/request` | donor (owner) | `{ orgId }`. The organization must be verified, not suspended, collect in the pickup city (home or service city) and accept at least one of the categories. → `REQUESTED` |
| POST | `/donations/:id/cancel` | donor (owner) | `{ reason? }`. A reason is required once the donation is `ACCEPTED`. → `CANCELLED` |
| GET | `/organizations/suggest?donationId=` | donor (owner) | Verified organizations that can take this donation, ranked: based in the pickup city first, then by matching categories. Each has a `matchReason` such as "Accepts Kids, Toys · Based in Bengaluru". Optional `type` and `category`; `donation_id` also accepted |
| GET | `/ngo/requests` | ngo | Requests sent to my organization. `?status=pending\|accepted\|rejected\|expired\|cancelled` (default `pending`) `&page=`; includes `counts` |
| GET | `/ngo/requests/:donationId` | ngo (target) | Items, donor's **first name** and pickup **area** (city + PIN) only. Full name, address and phone appear only after you accept |
| POST | `/ngo/requests/:donationId/accept` | ngo (target) | `{ note? }` → `ACCEPTED` |
| POST | `/ngo/requests/:donationId/reject` | ngo (target) | `{ reason }` (required, 3–500 characters) → `REJECTED` |

The public `GET /organizations` filters (`city`, `type`, `category`) power the "Browse all" tab of the
donate wizard.

**Donation state machine** (`backend/src/services/donationStateMachine.ts`)

```
DRAFT ─donor─► REQUESTED ─NGO─► ACCEPTED ─other party accepts a slot─► SCHEDULED ─NGO─► COLLECTED ─NGO─► DISTRIBUTED
  │              │  │  │           │  │                                  │  │
  │ donor        │  │  │ NGO       │  │ donor (reason)                    │  │ donor (reason)
  ▼              │  │  ▼           │  ▼                                  │  ▼
CANCELLED ◄donor─┘  │ REJECTED ◄───┘ CANCELLED     NGO backs out (reason)│ CANCELLED
                    │    ▲   └──────────────── REJECTED ◄────────────────┘
          system    │    │ donor picks a NEW NGO
                    ▼    └──────────► REQUESTED
                 EXPIRED ────────────► REQUESTED

REQUESTED / ACCEPTED / SCHEDULED / COLLECTED ─complaint (donor or NGO)─► DISPUTED
DISPUTED ─admin─► the previous status (restore) or CANCELLED
```

ACCEPTED and SCHEDULED never expire. A pickup slot that passes without collection raises an alert
instead (see the jobs below).

`transitionDonation(db, donationId, toStatus, actor, { reason, orgId, slotId, beneficiariesHelped, restoreTo })` (and `transitionDonationTx` inside an existing transaction) is the only code that
changes `donations.status`. In one transaction it:

1. locks the row (`SELECT … FOR UPDATE`);
2. checks access: someone with no access gets 404;
3. checks the move against the map: an illegal move gets `409 INVALID_TRANSITION`;
4. checks that it's this party's move: otherwise `403`;
5. updates the donation and its `collection_requests` row, inserts `status_history`
   (`from_status`, `to_status`, `changed_by`, `reason`), and notifies the other party with a link
   to the donation.

Two simultaneous accepts therefore queue on the lock, and the second one gets a 409. A partial unique
index also allows only one active (pending or accepted) request per donation.

**Scheduled jobs** (`backend/src/services/jobs.service.ts`, hourly Cron Trigger `0 * * * *`). Each job
claims a donation with `UPDATE … WHERE <flag> IS NULL RETURNING` in the same transaction as its
notifications, so running it twice never sends anything twice:

- 24-hour pickup reminder to both parties (`reminder_sent_at`);
- an alert to both when a scheduled slot has passed without being collected (`missed_alert_sent_at`);
- request expiry: the NGO has `REQUEST_EXPIRY_DAYS` (default 5) to answer, and expiry also runs
  lazily on reads, so it works locally without cron;
- a "rate us" nudge to the donor 2 days after distribution, unless they already rated
  (`rate_nudge_sent_at`).

To fire the cron by hand while `npm run dev` is running:

```powershell
curl.exe "http://127.0.0.1:8787/cdn-cgi/local/scheduled"
```

### Phase 4 endpoints: scheduling, outcome, history, notifications

Times are ISO 8601 with an offset (stored in UTC, shown in Asia/Kolkata). Slot rules, checked on the
server: the slot starts at least 2 hours from now and within 14 days, lasts 1 to 4 hours, starts
between 08:00 and 20:00 IST, and ends the same day.

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| POST | `/donations/:id/slots` | donor or its NGO | `{ slotStart, slotEnd, note? }` (`slot_start` / `slot_end` also accepted). Only while `ACCEPTED`. Replaces any pending proposal |
| POST | `/donations/:id/slots/:slotId/accept` | the OTHER party | First agreement: `ACCEPTED → SCHEDULED`. A reschedule moves the slot, and the status stays `SCHEDULED` |
| POST | `/donations/:id/slots/:slotId/decline` | the OTHER party | `{ reason }` |
| POST | `/donations/:id/reschedule` | donor or its NGO | Same body as a slot plus `reason`. Only while `SCHEDULED`, at most 3 times; the old slot stays valid until the new one is accepted |
| POST | `/ngo/donations/:id/collected` | its NGO | `{ note? }`: `SCHEDULED → COLLECTED` |
| POST | `/ngo/donations/:id/distributed` | its NGO | `{ note?, beneficiaries_helped? }`: `COLLECTED → DISTRIBUTED` |
| POST | `/ngo/donations/:id/cancel` | its NGO | `{ reason }`: backs out of an accepted or scheduled pickup, and the donor gets it back as `REJECTED` |
| GET | `/ngo/pickups` | ngo | Scheduled pickups (overdue first, then by slot) and collected donations awaiting distribution |
| POST | `/donations/:id/rating` | donor (owner) | `{ score 1–5, comment? }`, only after `DISTRIBUTED`, once (`409 ALREADY_RATED`) |
| GET | `/donations/history`, `/ngo/history` | donor / ngo | `?status=A,B&from=&to=&category=&search=&sort=newest\|oldest\|updated\|pickup&page=`. Each row has status, item summary, organization or donor, dates and rating |
| GET | `/donations/history/export.csv`, `/ngo/history/export.csv` | donor / ngo | The caller's own rows only, same filters |
| GET | `/notifications/unread-count` | any | `{ unreadCount }`; the app polls it every 30 s while the tab is visible |

Notifications (`backend/src/notifications/`): `notifyEvent(type, donation, { to, data })` renders one
template per recipient role and hands it to every enabled channel. Each notification stores `type`,
`donation_id` and a deep link. The in-app channel writes a `notifications` row; the **email channel is
a stub** (it only logs) behind `EMAIL_NOTIFICATIONS=true`.

### Phase 5 endpoints: admin, complaints, KPIs

Every `/admin` route requires the admin role (donors and NGOs get 403), and every admin write is
recorded in `admin_actions` in the same transaction.

| Method | Path | Description |
| --- | --- | --- |
| POST | `/complaints` (donor or its NGO) | `{ donationId, type: no_show\|item_mismatch\|behaviour\|other, description }`. One open complaint per donation per user. An in-progress donation becomes `DISPUTED` and its previous status is stored |
| GET | `/complaints/mine` (donor or NGO) | My reports and their outcome |
| GET | `/admin/complaints` | `?status=&type=&page=`, with per-status `counts`; open ones are listed oldest first |
| GET | `/admin/complaints/:id` | Complaint, both parties' contact details, other complaints on the donation |
| PATCH | `/admin/complaints/:id` | `{ action: start_review\|resolve\|dismiss, resolution_note, donation_outcome: restore\|cancel }`. A note is required to close. Closing restores the previous status or cancels the donation, and closes every open complaint on it |
| GET | `/admin/donations` | `?status=&city=&org_id=&donor=&from=&to=&search=&flagged=true&page=`, with `totals` (donations, items, per status) |
| GET | `/admin/donations/:id` | Full detail: items, parties, timeline, slots, complaints |
| PATCH | `/admin/donations/:id/clear-flag` | Clears a review flag |
| GET | `/admin/donors` | Donors with activity counts (`?search=&city=`) |
| GET | `/admin/organizations` | Phase 2 list plus `activity` (requests, accepted, active, distributed, flagged, average rating) |
| PATCH | `/admin/organizations/:id/suspend` \| `/unsuspend` | `{ reason }`. Suspension hides the NGO, blocks new requests and forward moves, flags its active donations and notifies the NGO and the affected donors |
| GET / POST | `/admin/categories` | Tree with usage counts / `{ name, parentId?, description? }` |
| PUT | `/admin/categories/:id` | Rename / describe |
| PATCH | `/admin/categories/:id/active` | `{ active }`; deactivating a group hides its subcategories too |
| PATCH | `/admin/categories/reorder` | `{ parentId, orderedIds }` |
| DELETE | `/admin/categories/:id` | Only if unused (`409 CATEGORY_IN_USE`; deactivate instead) |
| GET | `/admin/kpis` | `?from=&to=&city=` (default: the last 12 weeks). Current and previous period. Cached ~60 s with the Workers Cache API |
| GET | `/admin/kpis/timeseries` | `?metric=created\|collected\|distributed\|items&interval=week\|month` |
| GET | `/admin/kpis/breakdowns` | Items by category, donations by city, funnel with drop-off, top NGOs |
| GET | `/admin/reports/donations.csv`, `organizations.csv`, `kpis.csv` | Streamed CSV with the same filters. Cells starting with `= + - @` are prefixed with `'` |

**KPI definitions** (each is one SQL aggregate):

- **Donations** are donations sent to an NGO at least once. Each event counts in the period of its
  own timestamp: created, collected or distributed.
- **Repeat donation rate** = donors with 2 or more donations / donors with at least 1, among
  donations created in the period.
- **Collection time** = first `REQUESTED` → `COLLECTED`, from `status_history` (mean and median).
- **NGO response time** = each `REQUESTED → ACCEPTED/REJECTED` answer, timed from the request it
  answers.
- **Acceptance rate** = accepted / (accepted + rejected).
- **Satisfaction** = mean rating and its 1–5 distribution.

IDs in paths that aren't UUIDs, and resources that belong to someone else, both return **404**, so
the API never confirms that another user's resource exists.

**Register a donor**

```json
POST /auth/register
{ "role": "donor", "name": "Asha", "email": "asha@example.com", "phone": "98765 43210", "password": "at-least-8" }
```

**Register an organization** (`type`: `ngo` | `orphanage` | `individual`; `registrationNo` is an NGO Darpan ID such as `MH/2017/0123456`, required except for `individual`)

```json
{ "role": "ngo", "name": "Ravi", "email": "ravi@seva.org", "phone": "+919876500000", "password": "at-least-8",
  "organization": { "type": "ngo", "name": "Seva Foundation", "registrationNo": "KA/2019/0042317", "city": "Bengaluru" } }
```

**User object** (no endpoint ever returns `password_hash` or `salt`)

```json
{ "id": "uuid", "role": "ngo", "name": "Ravi", "email": "ravi@seva.org", "phone": "+919876500000",
  "status": "active", "createdAt": "…",
  "organization": { "id": "uuid", "type": "ngo", "name": "Seva Foundation", "registrationNo": "KA/2019/0042317",
                    "city": "Bengaluru", "verificationStatus": "pending", "verifiedAt": null },
  "donorProfile": null }
```

**Error format** (every error, including 404 and malformed JSON):

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Some fields are missing or invalid.",
             "details": [ { "field": "email", "message": "Enter a valid email address." } ] } }
```

| Code                  | Status | When                                            |
| --------------------- | ------ | ----------------------------------------------- |
| `VALIDATION_ERROR`    | 422    | Well-formed request with invalid fields (see `details`) |
| `BAD_REQUEST`         | 400    | Malformed JSON                                  |
| `UNAUTHORIZED`        | 401    | Missing or invalid token                        |
| `TOKEN_EXPIRED`       | 401    | Token past its `exp`                            |
| `INVALID_CREDENTIALS` | 401    | Wrong email or password (same message for both) |
| `FORBIDDEN`           | 403    | Wrong role                                      |
| `ACCOUNT_SUSPENDED`   | 403    | User status is `suspended`                      |
| `NOT_FOUND`           | 404    | Unknown route, missing resource, or someone else's resource |
| `CONFLICT`            | 409    | Email already registered                        |
| `ORGANIZATION_EXISTS` | 409    | Second `POST /organizations` for the same account |
| `INVALID_TRANSITION`  | 409    | Verification decision, or donation status change, not allowed from the current status |
| `NOT_DRAFT`           | 409    | Editing or deleting a donation that was already sent |
| `ORG_ALREADY_TRIED`   | 409    | Re-sending a donation to an organization it was already sent to |
| `NO_ITEMS`            | 409    | Sending a donation without items                |
| `NOT_OVERDUE`         | 409    | Expiring a request before its deadline (system only) |
| `ORG_NOT_ACTIVE`      | 409    | A suspended or no-longer-verified NGO tries to accept |
| `NO_ORGANIZATION`     | 409    | NGO account without an organization profile opens the inbox |
| `NOT_ACCEPTED` / `ALREADY_SCHEDULED` / `NOT_SCHEDULED` | 409 | Slot proposed in the wrong status (use reschedule once scheduled) |
| `SLOT_NOT_PENDING` / `SLOT_IN_PAST` | 409 | Proposal already answered or replaced / its time has passed |
| `RESCHEDULE_LIMIT`    | 409    | Already rescheduled 3 times                     |
| `NOT_DISTRIBUTED` / `ALREADY_RATED` | 409 | Rating too early / twice                        |
| `COMPLAINT_EXISTS`    | 409    | You already have an open complaint on this donation |
| `NOT_SENT`            | 409    | Complaint on a draft                            |
| `INVALID_COMPLAINT_STATE` | 409 | Complaint already under review / closed        |
| `RESTORE_MISMATCH` / `RESTORE_UNKNOWN` | 409 | Disputed donation restored to the wrong / an unknown status |
| `CATEGORY_IN_USE` / `PARENT_INACTIVE` | 409 | Delete a used category / activate under an inactive group |
| `NO_CHANGE`           | 409    | Suspending an already suspended organization (or the reverse) |
| `ADDRESS_IN_USE`      | 409    | Address is used by a donation still in progress |
| `ADDRESS_LIMIT`       | 409    | Already 10 saved addresses                      |
| `PAYLOAD_TOO_LARGE`   | 413    | Body over 32 KB                                 |
| `RATE_LIMITED`        | 429    | Too many auth attempts or writes (`Retry-After` header set) |
| `INTERNAL_ERROR`      | 500    | Unexpected error (details are logged server-side only) |

**Role guard usage** (backend):

```ts
import { requireRole } from './middleware/auth';
adminRoutes.use('*', requireRole('admin'));             // whole router
app.get('/x', requireRole('donor', 'ngo'), handler);    // several roles
```

---

## Security notes

- **Passwords**: PBKDF2-HMAC-SHA256 with a random 16-byte salt per user, compared in constant time.
  When a login email does not exist, the server still runs the hash, so response timing does not show
  which emails are registered.
- **Responses**: SQL for public data lists its columns explicitly. Only the two credential lookups
  ever select `password_hash` and `salt`, and those values never leave the service layer.
- **JWT**: HS256 with the algorithm pinned on verify, 8-hour lifetime (`JWT_TTL_SECONDS`), and claims
  `sub`, `role`, `iat`, `exp`. `/users/me` re-reads the user, so deleted or suspended accounts are
  refused even with a valid token.
- **Token storage (frontend)**: `sessionStorage`, plus an automatic logout timer at `exp` and on any
  401. Cookies were not chosen because `*.pages.dev` and `*.workers.dev` are different sites, and
  browsers increasingly block third-party cookies. `sessionStorage` is cleared when the tab closes,
  which also suits shared phones. The UI never renders user data as raw HTML.
- **Rate limiting**: a fixed-window limit per IP per route on `/auth/register` and `/auth/login`
  (default 10 per 60 s). It lives in isolate memory, so in production it is best-effort per isolate.
  For a hard global limit, add a free Cloudflare WAF rate-limiting rule on `/auth/*`.
- **CORS**: only origins listed in `CORS_ORIGINS` get CORS headers.
- **Other**: secure headers (`hono/secure-headers`), 32 KB body limit, and validated config (the
  Worker refuses to run with a missing or short `JWT_SECRET`).

## Password hashing and tuning

`PBKDF2_ITERATIONS` (default **50,000**, allowed range 10,000–100,000) sets the cost of each hash.
The value is stored inside each hash (`pbkdf2_sha256$<iterations>$<hash>`). You can therefore change
the setting at any time: old hashes still verify, and they are re-hashed with the new count on the
user's next successful login.

How to choose the value:

- The **Workers Free plan allows 10 ms of CPU per request**. Measured on a typical laptop, one hash
  costs about 4 ms at 25k, 7.5 ms at 50k and 14 ms at 100k iterations. 50k leaves headroom for the
  rest of the request. 100k would regularly exceed the limit (error 1102).
- **100,000 is the maximum** the Workers runtime accepts for PBKDF2.
- To tune it, deploy, run `npx wrangler tail --env production`, and log in a few times. If you see
  `Exceeded CPU` errors, lower the value. On the Workers Paid plan, raise it to 100,000.
- Set it in `wrangler.jsonc` (`vars`) for production, or in `backend/.env` locally.

---

## Database and migrations

Migrations are plain SQL files in `db/migrations`, named `NNN_description.sql`. The runner
(`backend/scripts/migrate.ts`) applies the files in name order. Each file runs in a transaction and
is recorded in `schema_migrations`. To change the schema, **add a new file**; never edit a file that
has already been applied.

| Migration | Tables |
| --------- | ------ |
| `001` | `users`, `addresses`, `donor_profiles`, `organizations` |
| `002` | `categories`, `donations`, `donation_items`, `collection_requests`, `status_history` |
| `003` | `notifications`, `complaints`, `ratings` |
| `004` | Phase 2: organization onboarding columns (description, contact, address, `service_cities[]`, website, `document_url`, `rejection_reason`, `submitted_at`, `suspended`), `org_categories`, `verification_log`, address-book columns (`label`, `is_default`, `landmark`, `archived_at`), `notifications.link`; indexes on `organizations(verification_status, city)`, `verification_log(org_id)`, a GIN index on `service_cities`, and a partial unique index allowing at most one default address per user |
| `005` | Mobile verification: `users.phone_verified_at` and `phone_otps` (hashed codes, attempts, expiry) |

Highlights:

- UUID primary keys (`gen_random_uuid()`), except `categories` (identity int) and `status_history`
  (bigint).
- Enumerations use `TEXT` + `CHECK` (easier to extend than Postgres `ENUM`). Donation statuses are
  `DRAFT, REQUESTED, ACCEPTED, SCHEDULED, COLLECTED, DISTRIBUTED, REJECTED, CANCELLED, EXPIRED, DISPUTED`.
- Indexes exist on `city` (organizations, addresses), `status` (donations, collection requests,
  complaints), `donor_id` and `org_id`, plus every foreign key used for lookups.
- Integrity checks include: email stored lower-case and unique; Indian 6-digit PIN code; a non-draft
  donation must have an organization; a rejected collection request must have a reason; a reviewed
  organization must have `verified_at`; one rating per donation, scored 1–5.
- Pickup slots use `TSTZRANGE`, so a slot is a real time window.

The seed creates the admin and two category trees: **Clothes** (Men, Women, Kids, Winter Wear,
Footwear) and **Household Items** (Kitchenware, Bedding & Linen, Furniture, Small Appliances, Books &
Stationery, Toys).

---

## Deployment plan (Cloudflare + Neon + Hyperdrive)

```
Browser ──> Cloudflare Pages (React SPA)
   │
   └──HTTPS──> Cloudflare Worker (Hono API) ──Hyperdrive (pooled)──> Neon Postgres
```

The Worker uses `env.HYPERDRIVE.connectionString` when the binding exists and falls back to
`env.DATABASE_URL` otherwise (`backend/src/middleware/context.ts`). Switching between environments
needs **no code change**. Locally there is no Hyperdrive binding, so `DATABASE_URL` from `.env` is
used. In production, `wrangler deploy --env production` attaches the binding.

1. **Neon**: create a free project and database. Copy the **direct (non-pooled)** connection string,
   because Hyperdrive does the pooling.
2. **Migrate and seed Neon** from your machine. A shell variable takes precedence over `backend/.env`:
   ```bash
   DATABASE_URL="postgres://…neon.tech/neondb?sslmode=require" npm run db:setup
   ```
   ```powershell
   $env:DATABASE_URL="postgres://…neon.tech/neondb?sslmode=require"; npm run db:setup
   ```
   Use a strong `ADMIN_PASSWORD` for production.
3. **Hyperdrive**:
   `npx wrangler hyperdrive create donation-reuse-db --connection-string="<Neon direct URL>"`.
   Paste the returned id into `backend/wrangler.jsonc` under `env.production.hyperdrive[0].id`.
4. **Secrets and vars**: run `npx wrangler secret put JWT_SECRET --env production` (use a new random
   value). Set `CORS_ORIGINS` in `env.production.vars` to your Pages URL.
5. **Deploy the API**: `npm run deploy --workspace backend`. This runs `wrangler deploy --env production`
   and prints the `*.workers.dev` URL.
6. **Deploy the frontend**: build with the API URL, then upload:
   ```bash
   VITE_API_URL="https://donation-reuse-api.<account>.workers.dev" npm run build
   npx wrangler pages deploy frontend/dist --project-name donation-reuse
   ```
   You can also connect the Git repo in the Pages dashboard: root directory `frontend`, build command
   `npm run build`, output `dist`, and env vars `VITE_API_URL` and `VITE_SITE_URL` (your Pages URL,
   which makes the social-share image link absolute). Pages serves `index.html` for unknown paths
   (SPA mode), so deep links like `/donor/addresses` work.
7. **Hardening (still free)**: add a WAF rate-limiting rule on `/auth/*` and on write methods, and
   check `/health` after each deploy.

---

## Assumptions

Decisions made without asking, per the brief:

1. **Region: India.** Phone numbers must be **Indian mobile numbers**: 10 digits starting with 6–9,
   optionally prefixed by `+91`, `91` or `0`. Spaces, dashes, dots and brackets are ignored. Numbers
   are stored in E.164 form (`+919876543210`). Landlines and foreign numbers are rejected, because
   pickups are coordinated by mobile. PIN codes are 6 digits.
2. **The NGO role covers orphanages and individual beneficiaries.** Each `ngo` user owns exactly one
   `organizations` row (`type` = ngo | orphanage | individual), created with
   `verification_status = 'pending'`. `registration_no` must be an **NGO Darpan Unique ID**
   (NITI Aayog), formatted as state code / year / 7 digits, e.g. `MH/2017/0123456`. Input is
   upper-cased and spaces are removed. The ID is required for NGOs and orphanages and optional for
   individuals. Phone-like or free-form values are rejected. These format rules live in the API
   (`backend/src/schemas/common.ts`); the database only enforces a generic phone shape, so the rules
   can be relaxed later without a migration.
3. **Phone is required at sign-up** for donors and NGOs, since pickups need it. It is nullable in the
   database, so the admin can have none.
4. **Admin accounts** come only from the seed script (`ADMIN_EMAIL` / `ADMIN_PASSWORD`). Re-running
   the seed never resets an existing admin's password.
5. **User status** is `active | suspended`. Suspended users cannot log in or use `/users/me`.
   Suspension tooling is planned for Phase 4.
6. **`addresses` has an extra `user_id` owner column** so later phases can authorize address access.
   `organizations` and `users` also have `created_at` / `updated_at` columns that the brief did not
   list.
7. **`scheduled_slot` and `proposed_slot` are `TSTZRANGE`** (a time window), not a single timestamp.
8. **The salt is stored in `users.salt` and the iteration count inside `password_hash`**, so the
   work factor can be tuned without a migration.
9. **Default PBKDF2 iterations are 50,000** to fit the Workers Free 10 ms CPU budget. See
   [tuning](#password-hashing-and-tuning).
10. **Register logs the user in** (returns a token) to save a step for users.
11. **JWTs are stateless with an 8-hour lifetime.** There are no refresh tokens or server-side
    revocation in Phase 1. `/users/me` re-checks the account on each call.
12. **The JWT lives in `sessionStorage`**, not a cookie, because Pages and Workers are on different
    sites. See [Security notes](#security-notes).
13. **Rate limiting is in-memory per isolate**, which is "basic" as the brief asks. A WAF rule is the
    production backstop.
14. **`/dashboards/:role` placeholder endpoints** exist so the role guard is exercised end to end.
    They carry no real data.
15. **`PUT /users/me` edits only name, phone and password.** Email and role changes are out of scope.
16. **The brand name "Donate & Reuse"** is a working title.
17. **Local dev uses `backend/.env`** (Wrangler loads `.env` when no `.dev.vars` exists), so wrangler
    and the Node scripts share one file. Its seed-only keys (`ADMIN_*`) are also visible to the local
    Worker, which is harmless locally and never deployed.

---

## Assumptions (Phase 2)

1. **The new migration is `004`, not `0002`.** Files `001`–`003` already existed, and the runner
   applies files in name order, so the next number keeps them ordered. Earlier migrations are
   untouched.
2. **`addresses.user_id` already existed** (added in Phase 1), so `004` only adds `label`,
   `is_default`, `landmark`, `archived_at` and `updated_at`. `donor_profiles.default_address_id` is
   kept and synced in the same transaction as `is_default`.
3. **Deleting an address:** if an *active* donation uses it (DRAFT, REQUESTED, ACCEPTED, SCHEDULED
   or DISPUTED), the API returns 409. If only finished donations use it, it is **archived** (hidden,
   not deleted) so past donations keep their pickup history. A donor can save at most 10 addresses.
4. **NGO sign-up no longer asks for organization details.** The account is created first, then the
   onboarding wizard creates the profile with `POST /organizations`. `POST /auth/register` still
   accepts the Phase 1 `organization` object for compatibility.
5. **Organization address:** the address is an `addresses` row owned by the NGO user, created and
   updated through the organization endpoints. The `/addresses` endpoints are for donors only.
6. **City names are normalized to Title Case** ("bengaluru" becomes "Bengaluru"), so filters can use
   exact matches and a GIN index. The home city is always added to `service_cities`.
7. **Verification rules:**
   - approve and reject apply only to pending profiles; revoke applies only to verified ones.
   - Revoking sets the status to `rejected` with the reason, so the NGO can fix the problem and
     resubmit.
   - A reason of at least 10 characters is required for reject and revoke.
   - `suspended` exists, and suspended organizations are hidden from the public directory, but
     suspension tooling is out of scope.
8. **"reopen" log entries have no admin.** `verification_log.admin_id` is NULL when the NGO itself
   reopened review, either by resubmitting after a rejection or by changing its name or Darpan ID
   while verified. Editing anything else keeps a verified profile verified.
9. **Admins are notified too:** new submissions and resubmissions notify every admin, with a link
   that opens the review drawer.
10. **Notifications have an optional `link`** (`notifications.link`) so the bell can take you to the
    right page. Delivery is polling (every 60 s and on tab focus); push or real-time can come later.
11. **Status codes:** field validation now returns **422** (Phase 1 used 400). Malformed JSON is still
    400. Other people's resources and non-UUID ids return **404**, not 403, so the API never confirms
    they exist.
12. **Rate limiting** now also covers write routes: 60 per user per minute
    (`WRITE_RATE_LIMIT_MAX`, `WRITE_RATE_LIMIT_WINDOW_SECONDS`). It is in-memory, the same as the
    auth limit.
13. **Public stats** (`/stats/public`) are aggregate counts only. "Items given" counts quantities
    from COLLECTED or DISTRIBUTED donations, so it is 0 until Phase 3 creates donations; the landing
    page then shows "Be the first" instead of 0.
14. **Artwork:** the Higgsfield image tools were requested, but the connected account had **0
    credits** (free plan, no free generations), so generation would have failed. Following the
    fallback rule:
    - Every illustration is hand-drawn **inline SVG** in one consistent style (see
      [DESIGN.md](DESIGN.md)). Inline SVG never breaks the build and needs no lazy loading.
    - Only the Open Graph image is a raster file, rendered from the hero SVG:
      `frontend/public/assets/og-image.png` (55 KB) and `og-image.webp` (22 KB).
    - The `<meta>` tag points at the PNG, because several social platforms still don't render WebP
      previews.
15. **Fonts** load from Google Fonts (Fraunces and Inter), the one external request the frontend
    makes. Self-hosting them is an easy later change if needed.
16. **Demo data is opt-in** via `DEMO_PASSWORD`. All demo names, IDs, phones and addresses are
    fictional, and the emails use the reserved `example.org` / `example.com` domains.
17. **The NGO onboarding draft is stored in `localStorage`**, per user and per device. It holds only
    the form fields, never the token, and is cleared after a successful submit.

### Mobile verification, location and notifications (Phase 2.1)

After sign-up, users go through a short **welcome setup** (`/welcome`): verify the mobile number,
fill the pickup address from the device location (donors only), and turn on notifications. Every
step can be skipped. A dashboard card reminds users until the phone is verified, and the
**Mobile & notifications** card on the profile/account page covers the same things.

18. **OTP via a pluggable SMS sender.** Real SMS is not free: Indian gateways charge per message and
    need DLT template registration. So `SMS_PROVIDER=console` (the default) prints the code in the
    API terminal.
    - Locally, `OTP_DEV_ECHO=true` also returns the code to the UI, which shows it in a "Development
      mode" box. This only works with the console sender.
    - For production, set `SMS_PROVIDER=twilio` plus `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` and
      `TWILIO_FROM` (store them as Wrangler secrets).
    - The Twilio adapter (`backend/src/lib/sms.ts`) is a standard REST call but has **not been tested
      against live Twilio**; try it with a trial account first.
19. **OTP rules:**
    - 6 random digits, stored only as an HMAC (keyed with `JWT_SECRET` and bound to the user).
    - Valid for 10 minutes, with 5 wrong tries per code.
    - At most one send per 60 seconds and 5 per hour.
    - Requesting a new code retires the old one.
    - Changing the phone number (`PUT /users/me` or `PUT /donor/profile`) clears
      `phone_verified_at`.
    - Endpoints: `POST /users/me/phone/send-otp` and `POST /users/me/phone/verify { code }`.
    - New error codes: `OTP_COOLDOWN` (429, with `retryAfter`), `OTP_LIMIT` (429), `OTP_EXPIRED`
      (410), `OTP_TOO_MANY_ATTEMPTS` (429), `PHONE_ALREADY_VERIFIED` (409), `SMS_FAILED` (502).
    - Migration `005` adds `users.phone_verified_at` and the `phone_otps` table.
20. **Verification isn't enforced yet.** Nothing blocks an unverified user today. Phase 3 should
    require a verified mobile before a donor schedules a pickup or an NGO accepts one.
21. **Location → address:**
    - The browser asks for permission only when the user presses **Use my current location** (in
      the welcome setup, the address drawer and the NGO wizard). Browsers penalise permission
      prompts that appear without a click.
    - The coordinates are turned into an address with OpenStreetMap **Nominatim**: free, no key,
      light user-triggered use only.
    - The user always reviews the address before saving, and the coordinates are saved in
      `addresses.lat/lng`.
    - For heavy production traffic, switch to a paid geocoder or a self-hosted Nominatim.
22. **Browser notifications:**
    - Permission is requested from a button ("Allow notifications").
    - New in-app notifications appear as a system notification when the tab is in the background
      (via a minimal service worker, `frontend/public/sw.js`, which Android needs), or as a toast
      when the tab is visible.
    - They arrive while the site is open in some tab. Alerts when the browser is closed need **Web
      Push** (VAPID keys, push subscriptions, sending from the Worker), which is planned for later.
23. **Password managers:** the Show/Hide control copies a browser-autofilled password into the
    form state before toggling, and the password form reads the fields directly on submit. Current
    passwords are never displayed or retrievable; only a hash is stored.

---

## Assumptions (Phase 3)

1. **The migration is `006_donation_requests.sql`, not "0003".** Migrations 001–005 already exist and
   the runner applies files in name order, so the new one takes the next number. Old migrations are
   unchanged.
2. **Some schema rules were already in place**, so 006 only adds what was missing:
   - `donation_items.condition` (new | like_new | good | fair) since 002.
   - The `status_history (donation_id, created_at)` index since 002.
   - `donations (donor_id)` / `(org_id)` are replaced by `(donor_id, status)` / `(org_id, status)`.
3. **"Active category" is enforced by a trigger.** A CHECK can't read another table, so a trigger
   rejects inserts of inactive categories. The API checks too and returns a friendly 422.
4. **Schema changes 006 needed beyond the brief:**
   - `status_history.reason`, to store reject/cancel reasons and the accept note.
   - `'expired'` as a `collection_requests` status.
   - A unique (`donation_id`, `category_id`, `condition`) constraint.
   - `donations.org_id` may now be NULL for `CANCELLED` too (a draft can be cancelled before an NGO
     is chosen).
5. **JSON field names are camelCase** (`orgId`, `pickupAddressId`, `preferredNote`), like the rest
   of the API. `GET /organizations/suggest` accepts both `donationId` and `donation_id`.
6. **The pickup address is optional while drafting.** The wizard saves the draft after step 1,
   before an address is chosen. An address is required to send the request.
7. **Creating a draft writes the first timeline entry** (`NULL → DRAFT`). It isn't a transition
   (nothing existed before), but it makes the timeline start at "Donation started".
8. **Error statuses follow Phase 2:**
   - A donation you can't access returns 404.
   - A legal move made by the wrong party (a donor "accepting", an NGO "cancelling") returns 403.
   - A move that isn't in the map returns 409.
   - The map is checked before the party, so the owner always gets the 409 for an illegal move.
   - Admins can't change donations in this phase (403).
9. **"Choose a NEW NGO" means any organization this donation hasn't been sent to before**
   (`409 ORG_ALREADY_TRIED`). Suggestions leave those organizations out, and the request rows keep
   the full history.
10. **Rejected and expired donations stay** until the donor re-sends them. The map has no
    `REJECTED/EXPIRED → CANCELLED`, so they can't be cancelled or deleted. An "archive" action could
    come later. Their pickup address may be archived meanwhile; re-sending still uses it.
11. **What an NGO sees:**
    - The NGO only ever sees its own part of a donation: its request, and the timeline from when it
      received the request until it was closed.
    - If the donor re-sends to someone else, the first NGO never learns who.
    - Before accepting it sees the donor's first name, the items, the donor's note and the pickup
      area (city + PIN code).
    - After accepting it also sees the donor's full name, street address, landmark and phone.
    - If the donor later cancels, those details are hidden again.
12. **The donor never sees an NGO's private fields** (phone, contact person, registration number,
    document, street address), only the public directory fields. Phase 4's pickup scheduling is where
    contact between the two would happen.
13. **Suggestion ranking:**
    - An organization "serves" the pickup city if it's based there or lists it in
      `service_cities`. Organizations based in the city rank first.
    - Category matching works like the directory filter: an NGO that accepts "Clothes" matches
      "Kids", and a donor's "Clothes (mixed)" matches an NGO that accepts "Kids".
    - The list is capped at 30, with no paging.
14. **The NGO inbox has five tabs.** The brief lists New / Accepted / Rejected / Expired; a
    **Cancelled** tab was added so an NGO can see requests the donor withdrew.
15. **Expiry runs both ways:**
    - The Cron Trigger runs every 15 minutes, and a lazy check runs before donation and request
      reads (scoped to that donor or organization, so it stays cheap).
    - Each overdue request expires in its own transaction. One that was answered in the meantime is
      skipped, because the lock makes it see the new status.
    - `REQUEST_EXPIRY_DAYS` (1–30, default 5) is a Wrangler var.
16. **Tests run against real PostgreSQL**, not mocks: locking, the partial unique index and the
    trigger are what's being tested.
    - `npm test` uses `DATABASE_URL` from `backend/.env`.
    - It creates users with `@example.test` emails and deletes them afterwards.
    - There are 57 tests, including two-connection races (double accept, accept vs cancel, two
      simultaneous sends).
17. **Demo data:**
    - The seed adds a second verified Bengaluru NGO (*Anchor Lane Welfare Society*), so the
      "declined → choose another NGO" flow can be tried.
    - It also adds five demo donations for the demo donor Kavya (draft, requested, accepted,
      declined, cancelled), written exactly as the state machine would.
    - They're only added if that donor has no donations yet.
18. **Notifications deep-link** to `/donor/donations/:id` or `/ngo/requests/:id`. In-app
    notifications fire on every transition. Browser/system notifications follow the Phase 2.1
    rules.
19. **A verified mobile number is still not required** to send or accept a donation (see Phase 2
    item 20). It moves to Phase 4, where it matters for arranging pickups.

---

## Assumptions (Phase 4)

1. **Migration numbering:** the brief's "0004" is `007_scheduling_and_notifications.sql`, because
   001–006 already exist.
2. **Columns that already existed:** `notifications.link` (since 004) and the
   `(user_id, read, created_at)` index (since 003). 007 adds `type`, `donation_id` and a partial
   index for the unread count.
3. **Extra columns** beyond the brief:
   - `slot_proposals`: `kind` (initial / reschedule), `reason` and `decline_reason`.
   - `donations`: `missed_alert_sent_at` and `rate_nudge_sent_at`, so the missed-pickup and
     rating jobs are idempotent like the reminder.
4. **"Either party can cancel" a scheduled pickup** is split by role, as the brief describes:
   - The donor cancels → `CANCELLED` (reason required).
   - The NGO cancels → `REJECTED` (reason required), so the donor can choose another NGO.
   - The same NGO back-out is also allowed from `ACCEPTED`.
5. **Agreeing on a time is the transition, proposing is not.** Proposing, superseding and declining
   slots doesn't change the status, so it isn't in `status_history`; the `slot_proposals` table
   keeps it.
   - Accepting the first proposal is `ACCEPTED → SCHEDULED`.
   - An accepted reschedule keeps `SCHEDULED` and shows in the timeline as "Pickup moved to …".
6. **The reschedule cap counts accepted reschedules** (`reschedule_count`, at most 3). A declined
   request doesn't use one up; a 4th proposal is refused with `RESCHEDULE_LIMIT`.
7. **Slot rules are read literally:** the start is between 08:00 and 20:00 IST, and the window ends
   the same IST day (so 20:00–24:00 is refused). The UI offers 2-hour windows from 8 am to 8 pm;
   the API also accepts any 1–4 hour window that fits the rules.
8. **Collecting before the slot starts is allowed** (the NGO and donor may agree to come earlier).
   Accepting a proposal whose time has already passed is refused (`SLOT_IN_PAST`).
9. **Address and phone visibility:**
   - The accepting NGO sees them while the donation is `ACCEPTED`, `SCHEDULED` or `COLLECTED`.
   - They're hidden again once it's distributed, cancelled or returned. Other NGOs never see them.
   - The pickups list shows them only for upcoming pickups.
10. **NGO history** lists every request the NGO received. For donations that moved on to another
    NGO, the status shown is how *its own* request ended (`REJECTED` / `EXPIRED` / `CANCELLED`); it
    never learns where the donation went.
11. **History date filters** (`from` / `to`) use the creation date, as India-time calendar days.
    Search covers the organization or donor name, the city, item categories and item notes.
12. **CSV exports** use UTF-8 with a BOM (so Excel opens it correctly), CRLF line endings and
    India-time timestamps. Formula cells are neutralised (see Phase 5, item 9).
13. **"Add to calendar"** builds an `.ics` file in the browser (UTC times, 1-hour reminder). No
    calendar service is used.
14. **Notification polling:**
    - Polling is cheap: `/notifications/unread-count` every 30 seconds while the tab is visible. The
      list is fetched only when the count changes.
    - A background tab keeps polling only if browser notifications are allowed (from Phase 2.1),
      because that's how they get delivered.
15. **The email channel** is a stub behind `EMAIL_NOTIFICATIONS=true`. It only logs and never sends.
    A real provider can be added in `notifications/notifier.ts` without touching business code.
16. **The cron now runs hourly** (`0 * * * *`), as the brief asks. Request expiry also runs lazily
    on reads, so nothing waits up to an hour from a user's point of view.

## Assumptions (Phase 5)

1. **Migration numbering:** the brief's "0005" is `008_admin_complaints_categories.sql`.
   - `complaints` (since 003) gets the missing columns, plus `donation_outcome` and `updated_at`.
   - `categories` gets `sort_order` (seeded alphabetically) and `description`.
   - New: `admin_actions`, plus `donations.flagged_at` / `flag_reason` and `demo_dataset` flags
     on `users` and `donations`.
2. **Which donations can be disputed:** only "in progress" donations (`REQUESTED`, `ACCEPTED`,
   `SCHEDULED`, `COLLECTED`) move to `DISPUTED`.
   - Complaints on finished or closed donations (`DISTRIBUTED`, `CANCELLED`, `REJECTED`,
     `EXPIRED`) are still accepted and reviewed, but don't change the status.
   - Drafts can't be reported (`NOT_SENT`).
3. **One dispute per donation:**
   - If the other party reports too, their complaint copies the stored previous status.
   - When an admin closes either complaint, every open complaint on that donation closes with it,
     and the donation's outcome is applied once.
4. **Notes and outcomes:**
   - `start_review` needs no note.
   - `resolve` and `dismiss` need a resolution note (5+ characters), which both parties see.
   - `resolve` needs an outcome; `dismiss` defaults to `restore`.
   - Restoring a `REQUESTED` donation gives the NGO at least 2 more days to answer.
5. **"Part of the donation"** means the donor, or the NGO it is currently with. An NGO that earlier
   declined it can't report on it (404, like any other donation that isn't theirs).
6. **Suspension:**
   - The organization is hidden from the directory and suggestions, and can't receive new requests
     or move donations forward (`ORG_NOT_ACTIVE`). It can still back out of a pickup.
   - Its active donations are flagged and listed first in the donations monitor (with a "Flagged
     for review only" filter).
   - Unsuspending clears those flags; an admin can also clear one flag by hand.
   - The NGO and the affected donors are notified.
7. **Categories:**
   - Deactivating a group also deactivates its subcategories, and a subcategory can't be
     re-activated under an inactive group.
   - Inactive categories disappear from the public tree, the donate wizard and NGO onboarding;
     existing donations and NGO profiles keep them.
   - Unused categories can be deleted; used ones only deactivated. Names stay unique within a group.
8. **KPI details:**
   - The period is India-time calendar days; the default is the last 12 weeks.
   - The trend compares with the equally long period just before.
   - The city filter is the pickup city (the NGO counts use home or service city, the donor count
     uses any saved address).
   - "Registered donors / NGOs" are totals at the time of the request, not limited to the period.
   - Collection time is measured from the *first* request, so time lost to a declined NGO counts.
9. **CSV formula injection:** text cells starting with `=`, `+`, `-`, `@`, tab or carriage return get
   a leading `'`. Numbers are written as numbers, so negative numbers stay numeric.
10. **Report streaming:** each report stream opens its own database connection and closes it when the
    stream ends or the client disconnects (the request's own connection closes as soon as the
    handler returns).
11. **KPI caching** uses the Workers Cache API with the full URL as the key, behind the admin check.
    Clients always get `private, no-store`. On a `*.workers.dev` subdomain the Cache API is a no-op,
    so caching takes effect on a custom domain; the queries are fast either way (well under 100 ms on
    the demo dataset).
12. **Charts are hand-built** SVG/CSS, not a library. Each has a caption, tooltips and a "Show the
    data" table (the text alternative). All admin pages are lazy-loaded, so donors and NGOs never
    download them.
13. **The demo dataset:**
    - It writes ordinary rows: 15 organizations, 140 donors and 300 donations, with deterministic
      randomness (seed 42).
    - It's flagged so `npm run db:demo -- wipe` removes it again. The wipe refuses to run if a *real*
      donation was sent to a demo organization.
    - Its accounts use `@demo-dataset.example` addresses and a random password, so nobody can log
      in as them.
    - Its job bookkeeping columns are pre-filled, so the hourly jobs don't send old reminders.
14. **The audit log** (`admin_actions`) records verification decisions too, which predate Phase 5.

---

## Phase 6 and later

- **Phase 6: hardening and launch.**
  - **Security pass:**
    - Threat-model the admin and dispute flows.
    - Dependency audit; CSP and security headers on Pages.
    - Rate limits backed by a Durable Object or WAF rule.
    - Password reset and admin 2FA.
    - Penetration-style checks on authorization (every route × every role).
  - **Performance check:**
    - Load-test the API through Hyperdrive.
    - `EXPLAIN ANALYZE` the dashboard and history queries on a larger synthetic dataset.
    - Lighthouse / Core Web Vitals on phones; bundle budget.
  - **Deployment:**
    - Neon project and branch, Hyperdrive config, `wrangler deploy --env production`.
    - Cloudflare Pages for the frontend, custom domain (so the KPI cache works).
    - Cron Trigger and secrets.
    - Migration and seed runbook, backups and point-in-time restore, uptime and error monitoring.
  - **Documentation:** a PRD (problem, users, scope, KPIs) and technical docs (architecture, data
    model and state-machine diagrams, API reference, runbooks).
- **Later:** real email/SMS channels behind the existing notifier, Web Push, private document uploads
  (R2 with signed URLs) instead of `document_url`, Hindi and regional-language translations, and CI
  (typecheck, build, `npm test` against a Postgres service container).
