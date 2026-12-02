# Donate & Reuse — Donation & Reuse Platform for Clothes and Household Items

A responsive web platform where **donors** list unused clothes and household items, choose a verified
**NGO / orphanage / individual beneficiary**, and schedule doorstep pickup. Organizations accept and
collect; **admins** verify organizations and monitor activity. No payments, fundraising or resale.

This repository contains **Phase 1**: the monorepo, the full database schema, authentication, user
profile APIs, and a mobile-first frontend with role-based (placeholder) dashboards. Everything runs
on free tiers (Cloudflare Workers + Pages, Neon Postgres, Hyperdrive).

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
- [Phase 2 and later](#phase-2-and-later)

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
│   ├── scripts/            # migrate.ts, seed.ts (run with Node via tsx)
│   └── src/
│       ├── index.ts        # app assembly: middleware order + route mounting
│       ├── config.ts       # env → validated, typed config
│       ├── types.ts        # bindings, auth claims, Hono context types
│       ├── db/             # pg client wrapper + users repository (SQL lives here)
│       ├── middleware/     # auth/requireRole, rate limit, config/db context, error handler
│       ├── routes/         # health, auth, users, dashboards (HTTP layer only)
│       ├── schemas/        # zod request schemas
│       ├── services/       # business logic (auth, users, tokens)
│       └── lib/            # password hashing, errors, validation helper
└── frontend/               # React SPA
    ├── .env.example        # VITE_API_URL
    └── src/
        ├── auth/           # AuthContext (session + expiry), ProtectedRoute/GuestOnly
        ├── components/     # Layout, accessible UI primitives
        ├── lib/            # api client, session storage, focus helper
        └── pages/          # Landing, Login, Register, dashboards/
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
| `npm run db:seed`     | Creates the admin user and the item categories                 |
| `npm run db:setup`    | Migrate, then seed                                             |
| `npm run typecheck`   | Type-checks backend (worker + scripts) and frontend            |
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
| `VALIDATION_ERROR`    | 400    | zod validation failed (see `details`)           |
| `BAD_REQUEST`         | 400    | Malformed JSON                                  |
| `UNAUTHORIZED`        | 401    | Missing or invalid token                        |
| `TOKEN_EXPIRED`       | 401    | Token past its `exp`                            |
| `INVALID_CREDENTIALS` | 401    | Wrong email or password (same message for both) |
| `FORBIDDEN`           | 403    | Wrong role                                      |
| `ACCOUNT_SUSPENDED`   | 403    | User status is `suspended`                      |
| `NOT_FOUND`           | 404    | Unknown route                                   |
| `CONFLICT`            | 409    | Email already registered                        |
| `PAYLOAD_TOO_LARGE`   | 413    | Body over 32 KB                                 |
| `RATE_LIMITED`        | 429    | Too many auth attempts (`Retry-After` header set) |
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
   `npm run build`, output `dist`, and env var `VITE_API_URL`. Pages serves `index.html` for unknown
   paths (SPA mode), so deep links like `/dashboard/donor` work.
7. **Hardening (still free)**: add a WAF rate-limiting rule on `/auth/*`, and check `/health` after
   each deploy.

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
   Suspension tooling is Phase 2+.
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

## Phase 2 and later

- **Phase 2: donations core.** Addresses CRUD (with the default pickup address), the donation draft
  flow with items and categories, choosing a verified organization, the status machine with
  `status_history`, and donor/NGO dashboards with real lists.
- **Phase 3: verification and scheduling.** The admin NGO verification queue (approve or reject with
  a reason), collection requests and proposed slots, accept/reject, pickup scheduling, and expiry of
  stale requests (Cron Trigger).
- **Phase 4: trust and engagement.** In-app notifications, complaints and disputes, ratings, an admin
  monitoring dashboard, and user suspension.
- **Cross-cutting.** Automated tests (Vitest + `@cloudflare/vitest-pool-workers`), CI
  (typecheck/build/migrate check), password reset by email, audit logging, a global rate limit (WAF
  or Durable Object), and translations (Hindi/regional languages) for wider accessibility.
