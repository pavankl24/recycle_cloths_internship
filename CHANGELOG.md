# Changelog

All notable changes, by phase.

## Phase 6 — Hardening, performance, deployment and documentation (December 2026)

### Security
- Sessions: 15-minute access tokens (memory only) and rotating refresh tokens
  (hashed, reuse detection, 30-second grace); `POST /auth/refresh`,
  `POST /auth/logout`.
- `POST /users/me/password` changes the password and signs out every other
  device; `PUT /users/me` no longer accepts password fields.
- Every request re-checks the account (token version, status, role), so
  suspension, deletion and password changes take effect at once.
- Login lockout (5 failures → 15 minutes, keyed by HMAC of the email, same
  for unknown emails); per-IP limits on public reads.
- Phone numbers, street addresses, landmarks and coordinates encrypted at rest
  (AES-256-GCM); `npm run db:encrypt` for migration and key rotation.
- Strong-secret checks (the Worker refuses to start with weak or missing
  secrets, `*` CORS or http origins in production); HTTPS required outside
  development.
- Strict security headers on the API and a strict CSP (no `unsafe-inline`) on
  the website; fonts self-hosted.
- PII-free structured error logging; 503 `DATABASE_UNAVAILABLE` with retry
  when the database is unreachable.
- Donor data export (`GET /donor/export`) and account deletion with
  anonymization (`DELETE /donor/account`).
- Demo accounts flag (cannot change password or be deleted).
- Route catalog + authorization matrix test over all 86 routes (401, 403,
  IDOR); security behaviour test suite.
- PBKDF2 default lowered from 50,000 to 20,000 iterations after measuring the
  Workers CPU budget.
- Dependencies pinned to exact versions; secret scan of the tree and history.
- Fix: session refresh was held to the strict login rate limit.

### Performance
- Migration 010: two indexes for KPI and monitor queries; KPI queries
  rewritten to aggregate in one pass (KPI cards 766 → 193 ms, breakdowns
  507 → 151 ms on 20,000 donations).
- Route-level code splitting (main bundle 147 → 110 KB gzip).
- Database connect retry with backoff; "Waking up the server" notice; GET
  retry on 503.
- Lighthouse (mobile): performance 97–100, accessibility 100, best practices 100 on landing, login and dashboard.

### Deployment
- Wrangler configs for production and preview (API) and an assets-only
  Worker for the website; GitHub Actions CI with deploy on `main`.
- Migration runner: advisory lock, checksums, dry run.
- Production seed (admin + categories) separate from the demo seed.
- `scripts/set-prod-env.ps1` for hidden-prompt production work.

### UI
- Quantity is picked with a drum ("cylinder") picker with tap-to-type.
- Landing page: readable "Start donating" button, pulsing "live" dot.
- Destructive quiet buttons show in red again; header buttons named for
  screen readers; darker section labels (contrast).

### Documentation
- New `/docs`: PRD, TECHNICAL, API (generated) + OpenAPI, SECURITY,
  PERFORMANCE, DEPLOYMENT, TESTING, USER_GUIDE, DEMO_SCRIPT, DECISIONS,
  RELEASE_REPORT, project report, video scripts, submission checklist.

## Phase 5 — Admin tools

KPI dashboard with charts, trends, print and CSV reports; donations monitor;
complaints that put a donation on hold as `DISPUTED` until resolved;
organization suspension with flagged donations; category management; audit
log of every admin write; optional demo dataset (300 donations).

## Phase 4 — Scheduling and outcomes

Pickup slot proposals and acceptance, up to 3 reschedules; collected and
distributed with people helped; ratings; central notification module with
in-app alerts and an email stub; hourly jobs (reminders, missed pickups,
expiry, rating nudges); history pages with CSV export.

## Phase 3 — Donations

4-step donate wizard with drafts; ranked NGO suggestions; requests and the
NGO inbox; the donation state machine as the single place where status
changes, with `status_history` and notifications; 5-day request expiry.

## Phase 2 — Profiles, onboarding and verification

Design system and redesigned UI; donor profile and address book; NGO
onboarding wizard; admin verification with audit trail; in-app
notifications; public directory; mobile OTP verification, location-assisted
addresses and browser notifications.

## Phase 1 — Foundations

Monorepo (npm workspaces), full database schema and migrations,
authentication (register, login, JWT), profile APIs, role-based dashboards.
