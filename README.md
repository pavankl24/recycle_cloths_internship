# Donate & Reuse

**A donation and reuse platform for clothes and household items.** Donors list
what they no longer use, choose a **verified** NGO, orphanage or individual in
need, and get it collected from their door. Organizations accept, schedule,
collect and record distribution; admins verify organizations, resolve
disputes and see the impact. No payments, no resale.

[![CI](https://github.com/pavankl24/recycle_cloths_internship/actions/workflows/ci.yml/badge.svg)](https://github.com/pavankl24/recycle_cloths_internship/actions/workflows/ci.yml)

**Live demo:** _not deployed yet — add the website URL here after following
[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)._
**Demo video:** _add link._ **Project report:** [docs/PROJECT_REPORT.md](docs/PROJECT_REPORT.md)

| Landing | Donate (mobile) | Admin: donations monitor |
| --- | --- | --- |
| ![Landing page](docs/screenshots/desktop-01-landing.png) | ![Quantity drum on a phone](docs/screenshots/mobile-05-donate-items.png) | ![Admin donations monitor](docs/screenshots/desktop-13-admin-donations.png) |

More screenshots: [docs/USER_GUIDE.md](docs/USER_GUIDE.md) and
[docs/screenshots/](docs/screenshots/).

## Features

**Donors**
- List items in a 4-step wizard (category, quantity drum picker, condition,
  notes); drafts are saved.
- Ranked suggestions of verified organizations that serve the city and accept
  the items; send to one at a time, choose another if declined or expired.
- Agree a pickup slot, reschedule up to 3 times, follow a timeline, rate the
  organization, report a problem.
- History with filters and CSV export; download all personal data; delete
  the account.

**Organizations (NGOs, orphanages, individual beneficiaries)**
- Onboarding wizard with NGO Darpan ID, service cities and accepted
  categories, then admin verification.
- Request inbox; accept or decline; the donor's address and phone appear only
  after accepting.
- Pickup scheduling, collected and distributed (people helped), history and
  CSV.

**Admins**
- KPI dashboard (trends, funnel, categories, cities, leaderboard, print and
  CSV reports).
- Verification queue, suspension, donations monitor, complaints and disputes,
  category management, audit log.

**Everyone**
- In-app and browser notifications, reminders and missed-pickup alerts,
  mobile OTP verification, accessible responsive UI (Lighthouse accessibility
  100 on the measured pages).

## Architecture

```mermaid
flowchart LR
  B["Browser (React SPA)"] -->|static files| W["Cloudflare Worker<br/>static assets"]
  B -->|"JSON API (CORS)"| A["Cloudflare Worker<br/>Hono API"]
  A --> H["Hyperdrive"] --> N[("Neon PostgreSQL")]
  C(("Hourly cron")) --> A
```

| Layer | Technology |
| --- | --- |
| Frontend | React 19, React Router 8, Vite 8, Tailwind CSS 4, TypeScript |
| API | Hono 4 on Cloudflare Workers, zod validation, TypeScript |
| Database | PostgreSQL (Neon in production) through Cloudflare Hyperdrive, `pg` driver |
| Auth | 15-minute HS256 access tokens + rotating refresh tokens, PBKDF2-SHA256 passwords |
| Hosting | Cloudflare Workers + Workers Static Assets, all on free tiers |
| Quality | Vitest against real PostgreSQL (225 tests), oxlint, GitHub Actions |

Details: [docs/TECHNICAL.md](docs/TECHNICAL.md).

## Quick start (local)

Prerequisites: Node.js 24 (20.12+ works), PostgreSQL 15 or newer.

```powershell
npm install
```

```powershell
Copy-Item backend/.env.example backend/.env; Copy-Item frontend/.env.example frontend/.env
```

Edit `backend/.env`: set `DATABASE_URL` for your local PostgreSQL and
generate `JWT_SECRET` and `DATA_ENCRYPTION_KEY` with the commands shown in
the file. Set `ADMIN_EMAIL` / `ADMIN_PASSWORD`, and `DEMO_PASSWORD` (plus
optionally `DEMO_ADMIN_PASSWORD`) if you want the demo accounts. Then:

```powershell
psql -U postgres -h localhost -c "CREATE DATABASE donation_reuse;"
```

```powershell
npm run db:migrate; npm run db:seed; npm run db:seed:demo
```

```powershell
npm run dev
```

Website http://localhost:5173 · API http://localhost:8787 ·
`npm run db:demo` loads 300 fictional donations for the dashboard.

### Demo accounts

Created by `npm run db:seed:demo` with the passwords you set in
`DEMO_PASSWORD` / `DEMO_ADMIN_PASSWORD` (locally) or at seed time on the
deployed app. All data is fictional.

| Role | Email |
| --- | --- |
| Donor | `demo.donor.kavya@example.com` |
| NGO (verified) | `demo.neemtree@example.org` |
| Admin | `demo.admin@example.org` |

### Useful scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | API (`wrangler dev`, :8787) and website (Vite, :5173) |
| `npm test` | backend tests against the database in `backend/.env` |
| `npm run typecheck` / `npm run lint` | TypeScript and oxlint |
| `npm run build` | production build of the website (also writes `dist/_headers`) |
| `npm run db:migrate` / `db:seed` / `db:seed:demo` / `db:demo` | schema, production seed, demo accounts, demo dataset |
| `npm run db:encrypt` | encrypt existing personal data / re-encrypt after a key rotation |
| `npm run docs:api` | regenerate `docs/API.md` and `docs/openapi.json` |
| `npm run check:secrets` | scan the tree and git history for secrets |

## Documentation

| Document | Contents |
| --- | --- |
| [PRD](docs/PRD.md) | problem, users, requirements, KPIs, traceability |
| [Technical](docs/TECHNICAL.md) | architecture, data model, state machine, request lifecycle |
| [API](docs/API.md) · [OpenAPI](docs/openapi.json) | every endpoint, generated from the code |
| [Security](docs/SECURITY.md) | sessions, encryption, headers, privacy rules, residual risks |
| [Performance](docs/PERFORMANCE.md) | query plans, Lighthouse, load test (measured) |
| [Deployment](docs/DEPLOYMENT.md) | step-by-step runbook, env vars, limits, rollback |
| [Testing](docs/TESTING.md) | suites, authorization matrix, what is not covered |
| [User guide](docs/USER_GUIDE.md) | how to use it, per role |
| [Demo script](docs/DEMO_SCRIPT.md) | 7-minute walkthrough |
| [Release report](docs/RELEASE_REPORT.md) | final acceptance results and open items |
| [Decisions](docs/DECISIONS.md) · [Design](docs/DESIGN.md) · [Changelog](CHANGELOG.md) | assumptions per phase, design system, history |

## Limitations

- Not deployed yet; all performance numbers are local measurements.
- No email delivery (stub only), no Web Push when the browser is closed, SMS
  only through a paid provider (untested against live Twilio).
- Free-tier limits apply (100,000 API requests and Hyperdrive queries per
  day, Neon compute hours); the database sleeps when idle, so the first
  request after a quiet period is slower.
- No frontend unit tests or automated browser tests in CI.
- PBKDF2 iterations are limited by the Workers free CPU budget
  (see [SECURITY.md](docs/SECURITY.md#passwords)).

## Future enhancements

Real email and SMS through the existing notifier, Web Push, private document
uploads for verification, Hindi and regional languages, admin two-factor
authentication and password reset, a custom domain with an `HttpOnly`
refresh cookie.

## About this project

This project was built as an internship project in six phases (see
[CHANGELOG.md](CHANGELOG.md)).
_Add your internship details here: organization, duration, mentor, your
role._

**Suggested repository description:** Donation & reuse platform for clothes
and household items: donors, verified NGOs and admins. React + Hono on
Cloudflare Workers, Neon Postgres.
**Suggested topics:** `donation`, `ngo`, `reuse`, `react`, `typescript`,
`hono`, `cloudflare-workers`, `postgresql`, `neon`, `hyperdrive`, `vite`,
`tailwindcss`.

## License

[MIT](LICENSE)
