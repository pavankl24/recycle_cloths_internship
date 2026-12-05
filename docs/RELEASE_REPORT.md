# Release report — Phase 6

**Date:** 4 December 2026 · **Scope:** security, performance, deployment
readiness, documentation and submission package for the Donate & Reuse
platform (Phases 1–5 already built).

**Verdict:** ready to deploy. Every automated check below passes on the final
code, and the full donor → NGO → admin journey works end to end through the
real UI on a local production-like build. **The app has not been deployed**:
the remaining steps need your Cloudflare, Neon and GitHub accounts (checklist
at the end).

## 1. Automated checks (final code, run on 4 December 2026)

| Check | Command | Result |
| --- | --- | --- |
| Backend tests (real PostgreSQL 19 locally) | `npm test` | **225 passed, 0 failed**, 5 files |
| Typecheck (API, scripts, tests, frontend) | `npm run typecheck` | exit 0, no errors |
| Lint (oxlint, warnings fail) | `npm run lint` | exit 0, no findings |
| Secret scan, tree + 31 commits | `npm run check:secrets` (+ `--self-test`) | no secrets; 2 reviewed allowlisted matches (one fake test secret); self-test passes |
| API docs match the code | `npm run docs:api -- --check` | up to date, 86 routes |
| Frontend production build | `npm run build` | builds in < 1 s |
| Dependency audit | `npm audit` | 3 high, one dev-only advisory (`ws` via wrangler's local simulator), accepted and documented in SECURITY.md |
| Deploy configuration | `wrangler deploy --dry-run` (API and website) | both valid; API bundle 1,292 KB / **239 KB gzip** |
| Migrations on an empty database | `npm run db:migrate` + `db:seed` + `db:seed:demo` | 10 migrations, 1 admin + 13 categories; demo: 7 NGOs, 2 donors, 5 donations, all flagged demo |
| Fresh-database test run (as in CI) | empty DB → migrate → seed → `npm test` | **225 passed** |

The GitHub Actions workflow itself has **not run yet** (nothing has been
pushed); its steps were reproduced locally as above.

### Bundle sizes (website)

| Asset | Size | Gzip |
| --- | ---: | ---: |
| Main JavaScript (React, React Router, GSAP + ScrollTrigger + SplitText, app shell, landing page) | 493 KB | 162.5 KB |
| CSS | 79 KB | 13.4 KB |
| 39 route chunks, largest `DonateWizard` | 1–23 KB each | ≤ 7.8 KB |
| All JavaScript together | 716 KB | 247 KB |
| Fonts (Latin subset used by default: Inter) | 48 KB | woff2 |

Before Phase 6 the main bundle was 504 KB (147 KB gzip) and the fonts came
from Google.

## 2. Authorization coverage

`backend/tests/authz.test.ts` (details in [TESTING.md](TESTING.md)):

| Check | Coverage | Result |
| --- | --- | --- |
| Every registered route has a declared access policy | 86 / 86 routes | pass |
| No token and forged token → 401 | 76 / 76 protected routes | pass |
| Each wrong role → 403 | 128 route × role combinations | pass |
| Allowed roles pass the guards | 100 combinations | pass |
| Another owner → 404, data unchanged | 24 / 24 owned-resource routes (28 cases) | pass |

## 3. End-to-end journey (local production-like build)

**Setup:** website = `npm run build` output served by `wrangler dev` with
the production static-asset configuration (SPA fallback, `_headers` CSP,
Brotli) on port 8790; API = `wrangler dev` (local workerd) on port 8787
against local PostgreSQL 19 with the demo data. Driver: `scripts/e2e.mjs`
(Playwright with Google Chrome), **through the user interface**, three
separate browser sessions (donor, NGO, admin). Screenshot of every step:
[docs/e2e/](e2e/). Raw result: [docs/e2e/result.json](e2e/result.json).

| # | Step (actor) | Result | Time |
| ---: | --- | --- | ---: |
| 1 | Donor registers | signed in, lands on the donor home | 2.7 s |
| 2 | NGO registers | lands on onboarding | 1.7 s |
| 3 | NGO completes onboarding (type, name, Darpan ID, description, categories, contact, address) | submitted for review | 3.5 s |
| 4 | Admin (demo admin) opens the queue and approves | verified | 2.6 s |
| 5 | Donor donates: Clothes › Men, quantity **12 typed on the drum**, adds a pickup address, chooses the new NGO from suggestions, sends | REQUESTED | 7.0 s |
| 6 | NGO accepts with a note | ACCEPTED; donor's address and phone become visible to the NGO | 1.9 s |
| 7 | NGO proposes a pickup slot for the next day | proposed | 0.7 s |
| 8 | Donor accepts the slot | SCHEDULED | 2.3 s |
| 9 | NGO marks collected | COLLECTED | 1.9 s |
| 10 | NGO marks distributed, 4 people helped | DISTRIBUTED | 0.6 s |
| 11 | Donor rates 5 stars with a comment | rating saved | 1.9 s |
| 12 | Donor reports a problem | complaint open | 0.4 s |
| 13 | Admin resolves the complaint with a note | resolved | 2.5 s |
| 14 | Admin opens the KPI dashboard | loads with KPIs and charts | 1.8 s |
| 15 | Admin downloads the donations CSV | `donations-2026-12-04.csv`, 311 rows, contains the new donation | 0.8 s |

**Database check after the run** (not only the UI): the donation's history
was `DRAFT > REQUESTED > ACCEPTED > SCHEDULED > COLLECTED > DISTRIBUTED`,
12 items, 4 people helped; one slot proposal `accepted`; rating 5 with the
comment; the complaint `resolved`; the audit log holds
`organization.approve` and `complaint.resolve`; the new donor's phone is
stored encrypted. The test accounts were deleted afterwards.

Issues found and fixed while running these checks:

- **Session refresh limited to 10/minute per IP**: reloading quickly, or many
  users behind one shared IP, were bounced to the login page. Fixed
  (120/minute) with a regression test.
- **Low-contrast "Start donating" button and grey "Delete" buttons**: variant
  styles overrode the intended colours. Fixed.
- **Header button names**: visible badge/initials not part of the accessible
  name, then a `display: contents` wrapper that Chrome ignores `aria-hidden`
  on. Fixed.

## 4. Performance and security summary

| Area | Result | Source |
| --- | --- | --- |
| Lighthouse mobile (median of 3), landing / login / donor dashboard | performance 96 / 100 / 100 (after the 5 December "Ocean blue" refresh; 98 / 97 / 98 before), accessibility 100, best practices 100 | [PERFORMANCE.md](PERFORMANCE.md) |
| KPI cards on 20,000 donations | 766 → 193 ms | PERFORMANCE.md |
| Load test, 10 connections, local | login 35 req/s, NGO directory 111 req/s, create donation 62 req/s, 0 errors | PERFORMANCE.md |
| Security pass | sessions with revocation, lockout, encryption at rest, headers/CSP, CORS, PII-free logs, donor export/delete | [SECURITY.md](SECURITY.md) |

All performance numbers are local; production adds network latency and
Neon cold starts.

## 5. Not verified

- Anything on real Cloudflare, Hyperdrive or Neon (not deployed).
- The GitHub Actions workflow on GitHub.
- Physical phones (checked at a 390 px mobile viewport).
- Twilio SMS against the live service.
- Behaviour under the free-plan quotas (documented from the providers' docs,
  not exercised).

## 6. Checklist: steps only you can do

Follow [DEPLOYMENT.md](DEPLOYMENT.md); none of these need anyone to see your
secrets.

- [ ] Create the Neon project; keep the **direct** connection string in your password manager (step 1).
- [ ] `npx wrangler login` (step 2); note your workers.dev subdomain.
- [ ] Generate `JWT_SECRET`, `DATA_ENCRYPTION_KEY` and an admin password; store them (step 3).
- [ ] Create the Hyperdrive config and put its id in `backend/wrangler.jsonc` (step 4).
- [ ] Run migrations and the production seed against Neon (step 5).
- [ ] Deploy the API, set the two secrets, check `/health` (steps 6–7).
- [ ] Set `CORS_ORIGINS` to the website URL and redeploy (step 8).
- [ ] Build with your `VITE_API_URL` and deploy the website (step 9).
- [ ] Optional: GitHub secrets `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` and variables `API_URL`, `SITE_URL`; push to `main` and confirm CI is green (step 10).
- [ ] Optional: demo accounts and demo data on the deployed database (step 11).
- [ ] Add an uptime monitor on `/health/live` (not `/health`).
- [ ] Run the smoke test on a phone and a laptop (DEPLOYMENT.md, "Smoke test").
- [ ] Fill in [SUBMISSION_LINKS.md](SUBMISSION_LINKS.md) and run `npm run check:links`.
- [ ] Add your internship details to the README's "About this project" and record the videos.
