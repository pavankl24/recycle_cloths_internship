# Testing

What is tested, how to run it, and what is **not** covered.

- [Summary](#summary)
- [Running the tests](#running-the-tests)
- [Backend test suites](#backend-test-suites)
- [The authorization matrix](#the-authorization-matrix)
- [Static checks](#static-checks)
- [Performance and load checks](#performance-and-load-checks)
- [End-to-end check](#end-to-end-check)
- [Continuous integration](#continuous-integration)
- [Not covered](#not-covered)

## Summary

| Check | Command | Last local result (4 Dec 2026) |
| --- | --- | --- |
| Backend tests (Vitest, real PostgreSQL) | `npm test` | **225 passed, 0 failed** (5 files) |
| Typecheck (backend, scripts, tests, frontend) | `npm run typecheck` | no errors |
| Lint (oxlint, warnings are errors) | `npm run lint` | no findings |
| Secret scan (tree + history) | `npm run check:secrets` | none (one reviewed allowlisted test value) |
| API docs up to date | `npm run docs:api -- --check` | up to date |
| Frontend production build | `npm run build` | builds; main JS 493 KB (162.5 KB gzip, includes GSAP) |
| Lighthouse (mobile), 3 pages | `node scripts/lighthouse.mjs` | performance 97–98, accessibility 100, best practices 100 (PERFORMANCE.md) |
| Load test | `node scripts/load-test.mjs` | 0 errors (PERFORMANCE.md) |
| Query plans | `npx tsx backend/scripts/perf-explain.ts` | PERFORMANCE.md |

## Running the tests

The backend tests run against a **real PostgreSQL database**, not mocks:
row locks, the partial unique indexes, the category trigger and the
encryption all live in the database and are part of what is tested.

```powershell
npm run db:setup
```

```powershell
npm test
```

- `DATABASE_URL`, `JWT_SECRET` and `DATA_ENCRYPTION_KEY` come from
  `backend/.env` (or the environment in CI).
- The database needs the migrations and the production seed (categories).
- Tests create their own users with `@example.test` emails and delete them
  afterwards; they can run against the development database.
- Files run one at a time (`fileParallelism: false`); tests inside a file run
  in order.

## Backend test suites

| File | Tests | What it proves |
| --- | ---: | --- |
| `donationStateMachine.test.ts` | 106 | every allowed transition (with history rows and notifications); **every pair not in the map is rejected with 409 and changes nothing**; wrong-role attempts (403); ownership (404, no leak); request validation; concurrency races (two accepts, accept vs cancel, two sends) with real parallel connections; expiry (cron and lazy); re-request to a new NGO |
| `scheduling.test.ts` | 34 | slot rules (time window, IST hours, length, lead time); scheduling transitions; rescheduling cap; accept races; ratings; idempotent hourly jobs (reminder, missed pickup, rating nudge); history filters and CSV; pickup address privacy over the whole lifecycle |
| `admin.test.ts` | 21 | complaint lifecycle and disputes; admin-only routes; KPI formulas against a hand-built fixture; category rules; suspension; CSV formula-injection; dashboard queries under 3 s on the demo dataset |
| `authz.test.ts` | 37 | the route-by-route authorization matrix (next section) |
| `security.test.ts` | 27 | sessions (short access token, hashed refresh tokens, rotation, reuse detection, race inside the grace window, logout, password change revokes all sessions, demo accounts, suspended accounts, forged and `alg: none` tokens); generic login errors; lockout for real and unknown emails; per-IP rate limit; encryption at rest; NGO and donor privacy; security headers; CORS; 413; HTTPS required outside development; 503 when the database is unreachable; configuration checks (weak secrets, `*` origins); donor export and deletion |

## The authorization matrix

`backend/tests/authz.test.ts`, driven by `backend/src/routes/catalog.ts`:

| Check | Coverage |
| --- | --- |
| Catalog equals the registered routes (no route without a policy, no stale entry) | 86 routes |
| No token → 401, forged token → 401 | all 76 non-public routes (152 requests) |
| Wrong role → 403 | 40 routes as donor, 47 as NGO, 41 as admin (128 requests) |
| Allowed role gets past the guards (no 401/403/5xx) | 100 role × route probes |
| Another user of the same role → 404 (403/422 for ids in a body), data unchanged afterwards | all 24 owned-resource routes, 28 cases (donor vs donor, NGO vs NGO) |
| Control: the owner and the accepting NGO do get through | 2 |

## Static checks

- **TypeScript strict** in every package (`noUncheckedIndexedAccess`,
  `noUnusedLocals`).
- **oxlint** with correctness rules, React hooks rules and jsx-a11y
  (`scripts/oxlint.json`). Three reviewed false positives are annotated inline.
- **Secret scan** (`scripts/check-secrets.mjs --self-test` proves its rules
  still fire).
- **Generated docs check:** CI fails if `docs/API.md` / `openapi.json` do not
  match the route catalog.

## Performance and load checks

Scripts, method and results are in [PERFORMANCE.md](PERFORMANCE.md):
`backend/scripts/perf-explain.ts` (EXPLAIN ANALYZE of the real service
queries on 20,000 donations), `scripts/lighthouse.mjs`,
`scripts/load-test.mjs`. `admin.test.ts` also asserts the admin dashboard
queries answer in under 3 seconds on the demo dataset.

## End-to-end check

The full donor → NGO → admin journey (register, verify, donate, request,
accept, schedule, collect, distribute, rate, complain, resolve, KPIs, CSV)
was run against a local production-like build; steps and results are in
[RELEASE_REPORT.md](RELEASE_REPORT.md). It is not automated in CI.

## Continuous integration

`.github/workflows/ci.yml` on every push and pull request: install, generate
per-run secrets, typecheck, lint, API-docs check, secret scan, migrate + seed
a PostgreSQL 18 service container, `npm test`, frontend build. Pushes to
`main` that pass deploy both Workers (when the Cloudflare secrets are set).
The workflow has not yet run on GitHub (the repository had not been pushed
when this was written); the same steps were run locally against a fresh
database.

## Not covered

Stated plainly, so nobody assumes otherwise:

- **No frontend unit or component tests.** The UI is checked by TypeScript,
  lint, Lighthouse and the manual end-to-end run.
- **No automated browser end-to-end test in CI.**
- **Nothing was tested against real Cloudflare, Hyperdrive or Neon**; the
  app had not been deployed. Cold-start behaviour was tested by simulating an
  unreachable database.
- **Twilio** SMS has never been tested against the live service.
- **Real phones:** layouts were checked in a 375 px mobile viewport, not on
  physical devices.
- **Rate limits across isolates** (they are per isolate by design).
