# Technical documentation

How the Donate & Reuse platform is built. For the product view see
[PRD.md](PRD.md); for operations see [DEPLOYMENT.md](DEPLOYMENT.md); for the
endpoint list see [API.md](API.md).

- [Architecture](#architecture)
- [Technology choices](#technology-choices)
- [Repository layout](#repository-layout)
- [Data model](#data-model)
- [Donation state machine](#donation-state-machine)
- [Request lifecycle](#request-lifecycle)
- [Authentication and authorization](#authentication-and-authorization)
- [Notifications and scheduled jobs](#notifications-and-scheduled-jobs)
- [Caching](#caching)
- [Errors](#errors)
- [Frontend structure](#frontend-structure)
- [Decisions log](#decisions-log)

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    SPA["React SPA<br/>(access token in memory,<br/>refresh token in sessionStorage)"]
    SW["Service worker<br/>(system notifications only)"]
  end
  subgraph Cloudflare
    WEB["donation-reuse-web<br/>Workers Static Assets<br/>(index.html, JS, CSS, fonts, _headers)"]
    API["donation-reuse-api<br/>Worker: Hono + zod"]
    CRON(("Cron Trigger<br/>hourly"))
    HD["Hyperdrive<br/>(connection pool + read cache)"]
  end
  NEON[("Neon PostgreSQL<br/>scale to zero")]
  OSM["OpenStreetMap Nominatim<br/>(reverse geocoding, user-triggered)"]
  SMS["SMS provider<br/>(console by default; Twilio optional)"]

  SPA -->|GET static files| WEB
  SPA -->|"fetch JSON (CORS, Bearer token)"| API
  SPA -.->|"Use my location"| OSM
  CRON --> API
  API -->|"pg client per request"| HD --> NEON
  API -.->|OTP| SMS
  SW -.-> SPA
```

- **Two Workers, one origin each.** The website is static files served by an
  assets-only Worker (free, unlimited requests); every dynamic request goes to
  the API Worker.
- **The API is stateless.** Each request gets a fresh `pg` client through
  Hyperdrive, which keeps the real connection pool near Neon. Session state is
  in the database (token version, refresh tokens), rate-limit counters in
  isolate memory.
- **Locally** the same code runs under `wrangler dev` (workerd) with
  `DATABASE_URL` pointing at a local PostgreSQL, and Vite serves the SPA.

## Technology choices

| Layer | Choice | Why |
| --- | --- | --- |
| Hosting | Cloudflare Workers + Workers Static Assets | free tier, global, no servers; static assets free and unlimited; Cloudflare's recommended SPA hosting |
| API framework | Hono 4 | small, built for Workers, middleware model, typed context |
| Validation | zod 4 | one schema per request body/query; also generates the OpenAPI document |
| Database | PostgreSQL (Neon in production) | relational data with real constraints, row locks for the state machine, partial unique indexes |
| Connection | Cloudflare Hyperdrive + `pg` | Cloudflare's recommended driver; pooling and query cache in front of a scale-to-zero database |
| Frontend | React 19, React Router 8, Vite 8, Tailwind CSS 4 | component model, route-level code splitting, design tokens in CSS |
| Language | TypeScript 7 (strict) everywhere | one language for API, scripts, tests and UI |
| Tests | Vitest against a real PostgreSQL | the behaviour under test (locks, triggers, unique indexes) only exists in the database |
| Lint | oxlint | `typescript-eslint` does not support TypeScript 7 yet |
| Passwords | PBKDF2-SHA256 via Web Crypto | available natively in Workers; bcrypt/argon2 would need WASM and exceed the CPU budget |
| Charts | hand-built SVG | no chart library in the bundle; each chart has a data-table alternative |

## Repository layout

```
.
├── package.json              # npm workspaces + root scripts (dev, db:*, typecheck, lint, test, build, docs:api)
├── .github/workflows/ci.yml  # typecheck, lint, secret scan, tests on Postgres 18, build; deploy main
├── db/migrations/            # 001…010 plain SQL, applied in order by backend/scripts/migrate.ts
├── docs/                     # this documentation (+ perf/ measurement data, openapi.json)
├── scripts/                  # check-secrets, lighthouse, load-test, check-links, set-prod-env.ps1
├── backend/                  # the API Worker
│   ├── wrangler.jsonc        # local, preview and production configuration
│   ├── scripts/              # migrate, seed (production), seed-demo, demo-dataset, encrypt-pii, perf-explain, gen-api-docs
│   ├── tests/                # vitest: state machine, scheduling, admin/KPIs, authz matrix, security
│   └── src/
│       ├── index.ts          # middleware order + route mounting
│       ├── scheduled.ts      # hourly cron entry point
│       ├── config.ts         # env → validated config (refuses weak secrets)
│       ├── middleware/       # config/db context, HTTPS, auth + roles, rate limits, error handler
│       ├── routes/           # HTTP layer only; catalog.ts lists every route + access policy
│       ├── schemas/          # zod request schemas
│       ├── services/         # business rules; donationStateMachine.ts is the only place status changes
│       ├── db/               # pg client (retrying connect) + repositories
│       ├── notifications/    # notifyEvent + message templates (in-app; email stub)
│       └── lib/              # password, fieldCrypto (AES-GCM), log, csv, otp, sms, errors, validate
└── frontend/                 # the SPA
    ├── wrangler.jsonc        # assets-only Worker with SPA fallback
    ├── vite.config.ts        # also writes dist/_headers (CSP + security headers)
    └── src/
        ├── auth/             # AuthContext (session restore, refresh), route guards
        ├── lib/              # api client (refresh, retries, slow-request signal), session storage
        ├── components/ui/    # design system (Button, Modal, Drawer, Tabs, WheelPicker, …)
        ├── components/       # layout, donations, notifications, illustrations
        ├── hooks/            # useFetch, notifications context, helpers
        └── pages/            # public/, donor/, ngo/, admin/, shared/
```

## Data model

19 tables (migrations `001`–`010`). Generated from the database catalog;
column lists are in the migrations.

```mermaid
erDiagram
  users ||--o| donor_profiles : "has"
  users ||--o| organizations : "owns (NGO user)"
  users ||--o{ addresses : "owns"
  users ||--o{ donations : "donates"
  users ||--o{ notifications : "receives"
  users ||--o{ refresh_tokens : "sessions"
  users ||--o{ phone_otps : "verifies phone"
  users ||--o{ ratings : "rates"
  users ||--o{ complaints : "raises"
  users ||--o{ admin_actions : "admin writes"
  users ||--o{ verification_log : "admin decisions"
  organizations ||--o{ org_categories : "accepts"
  categories ||--o{ org_categories : ""
  categories ||--o{ categories : "parent of"
  organizations ||--o{ donations : "handles"
  organizations ||--o{ collection_requests : "receives"
  organizations ||--o{ verification_log : ""
  addresses ||--o{ donations : "pickup at"
  addresses ||--o| organizations : "office"
  donations ||--o{ donation_items : "contains"
  categories ||--o{ donation_items : ""
  donations ||--o{ collection_requests : "sent as"
  donations ||--o{ status_history : "timeline"
  donations ||--o{ slot_proposals : "pickup slots"
  donations ||--o| ratings : ""
  donations ||--o{ complaints : ""

  users {
    uuid id PK
    text role "donor | ngo | admin"
    text email "unique, lower-case"
    text phone "AES-GCM ciphertext"
    text status "active | suspended | deleted"
    int token_version "bumped to revoke sessions"
    bool demo_account
  }
  donations {
    uuid id PK
    uuid donor_id FK
    uuid org_id FK
    text status "state machine"
    uuid pickup_address_id FK
    timestamptz scheduled_start
    timestamptz collected_at
    timestamptz distributed_at
    int beneficiaries_helped
  }
  addresses {
    uuid id PK
    uuid user_id FK
    text line1 "AES-GCM ciphertext"
    text city "plain (filters, KPIs)"
    text pincode "plain"
    text lat "ciphertext"
    timestamptz archived_at
  }
  organizations {
    uuid id PK
    uuid user_id FK
    text type "ngo | orphanage | individual"
    text registration_no "NGO Darpan ID, private"
    text contact_phone "ciphertext, private"
    text verification_status "pending | verified | rejected"
    bool suspended
  }
  status_history {
    bigint id PK
    uuid donation_id FK
    text from_status
    text to_status
    uuid changed_by FK
    text reason
  }
  refresh_tokens {
    uuid id PK
    uuid user_id FK
    uuid family_id
    text token_hash "SHA-256, unique"
    timestamptz revoked_at
    uuid replaced_by FK
  }
```

Key constraints (all in the migrations):

- one active collection request per donation (partial unique index on
  `collection_requests (donation_id) WHERE status IN ('pending','accepted')`);
- one pending slot proposal per donation; one rating per donation; one open
  complaint per person per donation; one default address per user;
- a trigger rejects donation items in inactive categories;
- `donation_items (donation_id, category_id, condition)` is unique;
- length checks on every free-text column.

Other tables: `donation_items`, `categories`, `org_categories`,
`collection_requests`, `slot_proposals`, `ratings`, `complaints`,
`notifications`, `phone_otps`, `verification_log`, `admin_actions` (audit
log), `auth_throttle` (login lockout, keyed by HMAC), `refresh_tokens`,
`donor_profiles`, `schema_migrations` (migration runner bookkeeping with
checksums).

## Donation state machine

`backend/src/services/donationStateMachine.ts` is the **only** code that
changes `donations.status`. Each transition runs in one transaction: lock the
donation row, check the move is in the map, check the actor's role and
relationship, apply side effects (request rows, slots, timestamps), write
`status_history`, and queue notifications.

```mermaid
stateDiagram-v2
  [*] --> DRAFT : donor creates
  DRAFT --> REQUESTED : donor sends to an NGO
  DRAFT --> CANCELLED : donor
  REQUESTED --> ACCEPTED : NGO
  REQUESTED --> REJECTED : NGO (reason)
  REQUESTED --> CANCELLED : donor
  REQUESTED --> EXPIRED : system (5 days)
  ACCEPTED --> SCHEDULED : donor or NGO accepts a slot
  ACCEPTED --> CANCELLED : donor (reason)
  ACCEPTED --> REJECTED : NGO backs out (reason)
  SCHEDULED --> COLLECTED : NGO
  SCHEDULED --> CANCELLED : donor (reason)
  SCHEDULED --> REJECTED : NGO backs out (reason)
  COLLECTED --> DISTRIBUTED : NGO
  REJECTED --> REQUESTED : donor picks another NGO
  EXPIRED --> REQUESTED : donor picks another NGO
  REQUESTED --> DISPUTED : complaint
  ACCEPTED --> DISPUTED : complaint
  SCHEDULED --> DISPUTED : complaint
  COLLECTED --> DISPUTED : complaint
  DISPUTED --> REQUESTED : admin restores
  DISPUTED --> ACCEPTED : admin restores
  DISPUTED --> SCHEDULED : admin restores
  DISPUTED --> COLLECTED : admin restores
  DISPUTED --> CANCELLED : admin cancels (reason)
  DISTRIBUTED --> [*]
  CANCELLED --> [*]
```

| From | To | Who | Reason | Side effects |
| --- | --- | --- | --- | --- |
| DRAFT | REQUESTED | donor | – | needs items + pickup address; creates a pending collection request; sets `expires_at` |
| DRAFT | CANCELLED | donor | optional | – |
| REQUESTED | ACCEPTED | NGO (the one asked) | optional note | request accepted; donor's address and phone become visible to that NGO |
| REQUESTED | REJECTED | NGO | required | request rejected; donor may choose another NGO |
| REQUESTED | CANCELLED | donor | optional | request cancelled |
| REQUESTED | EXPIRED | system | – | hourly cron and lazy check on reads |
| ACCEPTED | SCHEDULED | donor or NGO | – | accepting the other party's slot proposal |
| ACCEPTED / SCHEDULED | CANCELLED | donor | required | – |
| ACCEPTED / SCHEDULED | REJECTED | NGO | required | NGO backs out; donor may choose another NGO |
| SCHEDULED | COLLECTED | NGO | optional note | `collected_at` |
| COLLECTED | DISTRIBUTED | NGO | optional note | `distributed_at`, people helped; donor may rate |
| REJECTED / EXPIRED | REQUESTED | donor | – | only to an NGO not tried before (`ORG_ALREADY_TRIED`) |
| REQUESTED / ACCEPTED / SCHEDULED / COLLECTED | DISPUTED | donor or NGO | complaint text | previous status stored on the complaint |
| DISPUTED | previous status or CANCELLED | admin | required | resolves every open complaint on the donation |

Rescheduling a `SCHEDULED` pickup does not change the status (at most 3
accepted reschedules); proposals live in `slot_proposals`.

Errors: an illegal move is 409 `INVALID_TRANSITION`; a legal move by the wrong
party is 403; a donation the caller has no relation to is 404.

## Request lifecycle

```mermaid
sequenceDiagram
  participant B as Browser
  participant W as API Worker
  participant H as Hyperdrive
  participant P as PostgreSQL
  B->>W: POST /donations/:id/request (Bearer token)
  Note over W: withConfig (validate env, set up AES key)<br/>secureHeaders, requireHttps, CORS, 32 KB body limit
  W->>W: requireRole("donor"): verify HS256 JWT
  W->>H: SELECT role, status, token_version FROM users (connect lazily, retry if Neon wakes)
  H->>P: (pooled connection)
  W->>W: per-user write rate limit, zod validation of the body
  W->>H: BEGIN; SELECT … FOR UPDATE; checks; UPDATE; INSERT status_history; notifications; COMMIT
  W-->>B: 200 JSON
  Note over W: waitUntil(db.close()) after the response
```

Middleware order (`backend/src/index.ts`): config → security headers → HTTPS
check → CORS → body limit → database context → routes (each router adds
`requireAuth`/`requireRole`, rate limits and `validate`) → error handler.

## Authentication and authorization

- **Sessions:** 15-minute HS256 access tokens carrying `sub`, `role` and `tv`
  (token version), plus opaque refresh tokens (SHA-256 stored) that rotate on
  every use, with reuse detection. Details and the threat model:
  [SECURITY.md](SECURITY.md#sessions-and-tokens).
- **Every authenticated request** re-reads `role, status, token_version` so
  suspension, deletion, role changes and password changes apply immediately.
- **Roles:** `requireRole('donor')` etc. on each router or route. The access
  policy of all 86 routes is declared in `backend/src/routes/catalog.ts`;
  `tests/authz.test.ts` fails if a route is missing there and calls every
  route anonymously, with each wrong role and as another owner.
- **Ownership:** repositories scope every query by owner; someone else's
  resource is a 404.
- **Privacy:** NGOs see a donor's street address and phone only after
  accepting and only while the pickup is ahead; the public directory never
  shows an NGO's registration number, phone, document link or street address.

## Notifications and scheduled jobs

- `notifications/notifier.ts` exposes `notifyEvent(tx, type, donationId,
  options)`. It runs inside the caller's transaction, so a notification exists
  only if the change it describes was committed. Messages come from
  `notifications/templates.ts` (one template per event and audience).
- **Channels:** in-app (the `notifications` table, read by polling
  `/notifications/unread-count` every 30 s while the tab is visible) and an
  **email stub** behind `EMAIL_NOTIFICATIONS` that only logs (no email is
  sent). The browser shows system notifications through a minimal service
  worker when permission is given.
- **Cron** (`0 * * * *`, `backend/src/scheduled.ts` → `jobs.service.ts`):
  pickup reminders, missed-pickup alerts, request expiry and rating nudges.
  Each job is idempotent (a `*_sent_at` column is set in the same transaction
  as the notification). Request expiry also runs lazily before reads.
- **SMS:** OTP codes only, through a pluggable sender (`console` by default;
  Twilio adapter untested against live Twilio).

## Caching

| What | Where | Lifetime |
| --- | --- | --- |
| Static assets (`/assets/*`, hashed names) | browser + Cloudflare | 1 year, immutable |
| `index.html`, `_headers` | Workers Static Assets default | revalidated |
| `/categories`, `/stats/public` | `Cache-Control: public` | 300 s / 120 s |
| Admin KPIs | Workers Cache API per URL, behind the admin check; clients get `private, no-store` | 60 s (no-op on `workers.dev`, works on a custom domain) |
| Read queries | Hyperdrive query cache | Hyperdrive default (60 s) |
| Everything with personal data | `no-store` | – |

## Errors

All errors are `{ "error": { "code", "message", "details"? } }`
(`lib/errors.ts`, `middleware/errorHandler.ts`). Status conventions: 401 not
signed in, 403 wrong role or suspended, 404 missing or not yours, 409 conflicts
with the current state, 413 too large, 422 invalid fields, 429 limits, 503
database unavailable. Unexpected errors return 500 `INTERNAL_ERROR` and are
logged without personal data (`lib/log.ts`). Full table in [API.md](API.md#errors).

## Frontend structure

- **Routing:** `App.tsx`; every page except the landing page is lazy-loaded.
  `ProtectedRoute` / `GuestOnly` guard by role.
- **Data:** `useFetch` for reads (ignores out-of-order responses), `api()` for
  everything (adds the token, renews it once on `TOKEN_EXPIRED`, retries a GET
  once on 503, signals slow requests for the "Waking up the server" banner).
- **Design system:** `components/ui` (documented in [DESIGN.md](DESIGN.md));
  44 px minimum touch targets, visible focus, reduced-motion support.
- **Accessibility:** native elements first (dialog, button, fieldset), ARIA
  only where needed (the quantity drum is an ARIA spinbutton), Lighthouse
  accessibility 100 on the measured pages.

## Decisions log

Assumptions and decisions made in each phase (formerly in the README) are in
[DECISIONS.md](DECISIONS.md).
