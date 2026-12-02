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
- [Phase 3 and later](#phase-3-and-later)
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
│   └── src/
│       ├── index.ts        # app assembly: middleware order + route mounting
│       ├── config.ts       # env → validated, typed config
│       ├── types.ts        # bindings, auth claims, Hono context types
│       ├── db/             # pg client + repositories (users, addresses, organizations, notifications, stats)
│       ├── middleware/     # auth/requireRole, rate limits, config/db context, error handler
│       ├── routes/         # HTTP layer only: auth, users, donor, addresses, organizations, admin, notifications, public
│       ├── schemas/        # zod request schemas
│       ├── services/       # business rules (auth, addresses, organizations, verification…)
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
| `INVALID_TRANSITION`  | 409    | Verification decision not allowed from the current status |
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

## Phase 3 and later

- **Phase 3: donation creation and NGO requests.**
  - Donors create a donation draft: items with category, quantity, condition and notes; a pickup
    address from the address book; and a chosen **verified** organization, filtered by city and
    accepted categories.
  - Submitting moves the donation from `DRAFT` to `REQUESTED` and creates a `collection_requests` row.
  - The NGO sees incoming requests and can accept (proposing a pickup window), or reject with a
    reason.
  - The donor confirms the slot, moving the donation from `ACCEPTED` to `SCHEDULED`.
  - The NGO marks it `COLLECTED` and then `DISTRIBUTED`.
  - Every transition is guarded by a small state machine and written to `status_history`, with a
    notification to the other party.
  - Donors can cancel before pickup, and stale requests expire through a Cron Trigger.
  - Donor and NGO dashboards get real lists (with filters), and the landing page's "Items given"
    counter turns on.
- **Phase 4: trust and engagement.** Complaints and disputes, ratings after distribution, admin
  monitoring (donations by status, flagged organizations), suspension tooling, and private document
  uploads (R2 with signed URLs) to replace `document_url` links.
- **Cross-cutting.** Automated tests (Vitest + `@cloudflare/vitest-pool-workers`; the API scenarios
  used to verify Phases 1–2 can become the first suite), CI (typecheck, build, migration check),
  password reset by email, a global rate limit (WAF or Durable Object), self-hosted fonts, and Hindi
  and regional-language translations.
