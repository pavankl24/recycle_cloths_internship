# Performance

Target: every page usable in **under 3 seconds** on a mid-range phone. This
document records what was measured in the Phase 6 performance pass, what was
changed, and what was **not** measured.

> **All numbers are local measurements** on a development laptop (AMD Ryzen 7
> 6800H, Windows 11, Node 24, PostgreSQL 19 on the same machine, API under
> `wrangler dev` / local `workerd`). Nothing here was measured on Cloudflare or
> Neon: the app had not been deployed when these runs were made. Production
> adds network latency between the browser, Cloudflare, Hyperdrive and Neon,
> and Neon's free compute is smaller than this laptop. Re-run the scripts
> below against the deployed app and record the results in
> [RELEASE_REPORT.md](RELEASE_REPORT.md).

- [Summary](#summary)
- [Database: the heaviest queries](#database-the-heaviest-queries)
- [Pagination and N+1](#pagination-and-n1)
- [Hyperdrive and connections](#hyperdrive-and-connections)
- [Cold starts (Neon scale-to-zero)](#cold-starts-neon-scale-to-zero)
- [Frontend](#frontend)
- [Lighthouse](#lighthouse)
- [Load test](#load-test)
- [How to reproduce](#how-to-reproduce)

## Summary

| Area | Before | After |
| --- | --- | --- |
| KPI cards (`GET /admin/kpis`, 20,000 donations) | 766 ms | **193 ms** |
| KPI breakdowns (`GET /admin/kpis/breakdowns`) | 507 ms | **151 ms** |
| Donation monitor (`GET /admin/donations`) | 107 ms | **57 ms** |
| Every donor/NGO/public read path | 0.4–12 ms | unchanged (already fast) |
| Main JavaScript bundle | 504 KB (147 KB gzip) | **356 KB (110 KB gzip)**; 493 KB (162.5 KB gzip) since the 5 December refreshes added GSAP, ScrollTrigger and SplitText |
| Third-party requests on page load | Google Fonts CSS + font files | **none** (self-hosted) |
| Lighthouse mobile, landing / login / donor dashboard | 99 / 98 / 100 performance; landing accessibility 95 | **98 / 97 / 98** performance (final build); **96 / 100 / 100** after the 5 December "Ocean blue" refresh; **100** accessibility and best practices on all three |
| Load test (local, 10 connections) | n/a | login 35 req/s, directory 111 req/s, create donation 62 req/s, 0 errors |

## Database: the heaviest queries

### Dataset

Two datasets were used:

- The **Phase 5 demo dataset** in the development database (300 demo
  donations plus the seeded demo accounts) — used for the end-to-end run.
- A **scaled copy** in a separate database `donation_reuse_perf`, so query
  plans reflect a realistic size. Generated with the same generator:
  `npm run db:demo -- --donations 20000 --donors 3000 --org-scale 10`.

| Table | Rows |
| --- | ---: |
| donations | 20,000 |
| status_history | 103,599 |
| donation_items | 39,244 |
| collection_requests | 20,896 |
| users | 3,151 |
| organizations | 150 |

`VACUUM ANALYZE` ran before each measurement.

### Method

`backend/scripts/perf-explain.ts` calls the **real service functions** behind
16 API paths, records every SQL statement they send (with parameters), then
runs `EXPLAIN (ANALYZE, BUFFERS)` on each statement and times each path end to
end (median of 7 runs, after one warm-up). Full plans are saved in
`docs/perf/explain-before.json`, `explain-after-indexes.json` and
`explain-after-rewrite.json`.

### Results (median ms per API path, database time only)

| Scenario | Route | Queries | Before | + indexes | + rewrites | Change |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| NGO directory (city filter) | `GET /organizations?city=Bengaluru` | 2 | 1.3 | 1.3 | 1.4 | ≈ |
| NGO directory (text search + category) | `GET /organizations?q=seva&category=1` | 2 | 2.3 | 1.9 | 1.9 | noise |
| Donor: my donations | `GET /donations` | 3 | 2.9 | 3.0 | 2.6 | noise |
| Donor: history | `GET /donations/history` | 3 | 3.2 | 3.4 | 2.5 | noise |
| NGO: request inbox | `GET /ngo/requests` | 4 | 6.6 | 6.7 | 5.8 | noise |
| NGO: history | `GET /ngo/history` | 4 | 12.3 | 10.8 | 10.6 | −14% |
| NGO: pickups | `GET /ngo/pickups` | 2 | 4.3 | 3.9 | 2.9 | noise |
| Admin: donation monitor | `GET /admin/donations` | 3 | 106.5 | 58.8 | 57.2 | **−46%** |
| Admin: donation monitor (search) | `GET /admin/donations?search=pune` | 3 | 123.2 | 116.3 | 116.2 | ≈ |
| Admin: donors | `GET /admin/donors` | 2 | 26.8 | 25.0 | 24.8 | ≈ |
| Admin: complaints | `GET /admin/complaints` | 3 | 7.8 | 6.9 | 7.0 | ≈ |
| Admin: KPI cards | `GET /admin/kpis` | 13 | 765.7 | 362.6 | 193.3 | **−75%** |
| Admin: KPI time series | `GET /admin/kpis/timeseries` | 1 | 10.2 | 9.7 | 10.0 | ≈ |
| Admin: KPI breakdowns | `GET /admin/kpis/breakdowns` | 5 | 507.2 | 252.5 | 150.7 | **−70%** |
| Public impact stats | `GET /stats/public` | 1 | 9.2 | 9.9 | 9.4 | ≈ |
| Notifications | `GET /notifications` | 2 | 0.4 | 0.6 | 0.4 | ≈ (empty table in this dataset) |

Changes of a millisecond or two on paths that take under ~10 ms are run-to-run
noise and are not claimed as improvements.

### What was slow, and why

The three slow paths had the same shape: for **each donation** they asked
"when did this donation first/last reach status X?" and "how many items does
it have?" as correlated subqueries.

| Statement | Before | Plan before | After | Plan after |
| --- | ---: | --- | ---: | --- |
| KPI collection time (REQUESTED → COLLECTED) | 377 ms | two subqueries per donation over `status_history_donation_id_idx`, reading every history row of each donation | 118 ms (worst KPI statement now) | one `GROUP BY` over `status_history` filtered to the two statuses, using the new `(donation_id, to_status, created_at)` index |
| KPI funnel (accepted / scheduled / collected / distributed) | 295 ms | four `EXISTS` subqueries per donation | 55 ms | one `LEFT JOIN status_history … GROUP BY` with `bool_or` per stage |
| Monitor totals (count + items) | 92 ms | per-donation `sum(quantity)` reading `donation_items` rows | 38 ms | index-only scan on the covering `donation_items (donation_id) INCLUDE (quantity)` |

### Changes

1. **Migration `010_performance_indexes.sql`:**
   - `status_history (donation_id, to_status, created_at)`: answers
     "first/last time this donation reached status X" and `EXISTS` checks from
     the index alone.
   - `donation_items (donation_id) INCLUDE (quantity)`: item totals as
     index-only scans. It replaces the plain `(donation_id)` index, which it
     fully covers.
2. **Set-based KPI queries** (`backend/src/services/kpi.service.ts`): item
   totals, collection time, the funnel and the city breakdown now aggregate in
   one pass (grouped joins) instead of one subquery per donation. The KPI
   formula tests (`tests/admin.test.ts`) pass unchanged, so the numbers are the
   same.
3. KPI responses are also cached for 60 s per isolate (Phase 5,
   `cachedJson`), so repeated dashboard loads do not re-run them.

### Left as is (and why)

- **Monitor search (116 ms):** `ILIKE '%text%'` across organization name,
  donor name, city, donation id and category names cannot use a B-tree index.
  A `pg_trgm` GIN index would help but needs one index per column searched
  and only pays off at much larger volumes; this is an admin-only screen well
  inside the budget.
- **Admin donors list (25 ms):** sorts all donors by latest activity, computed
  per donor; fine at 3,000 donors. At much larger scale, keep
  `last_activity_at` on `users`.
- **Requests with a `Seq Scan` on `donations`** in the NGO inbox/history are
  hash joins over the whole table at this size, chosen by the planner over the
  org index because most rows match the demo NGO; they take under 12 ms.

## Pagination and N+1

- Every list endpoint is paginated: `pageSize` is capped at 50
  (`paginationQuery`), CSV exports at 5,000 rows, the NGO pickups list at 200,
  notifications at 50.
- **No N+1 in lists:** the report above counts statements per API call; it is
  a small constant (1–13) independent of page size, because related data
  (item counts, category names, organization names) is joined or aggregated
  in the same statement.
- Fixed in this pass: the admin donation detail loaded each complaint with its
  own query; it now loads them in one (`complaints.forDonation`).
- Known and accepted: suspending an organization sends one notification per
  affected donation inside the transaction (each message needs that donation's
  details). It is a rare admin action that touches a handful of donations.
- Authentication adds **one primary-key lookup per request** (token version,
  status and role; see SECURITY.md). It is an index lookup on `users_pkey`.

## Hyperdrive and connections

Implemented as Cloudflare documents for Hyperdrive with `pg`:

- A **new `pg` Client per request** (`createDb` in `db/client.ts`); Hyperdrive
  keeps the actual pool of connections to Neon, so connecting is cheap.
- The connection is opened **lazily** (requests that never touch the database,
  such as CORS preflights and `/health/live`, open none) and **closed after the
  response** with `ctx.waitUntil(db.close())`.
- Locally there is no Hyperdrive: each request opens a real TCP connection to
  Postgres, which is the main cost in the local load test below. Production
  should be faster per request on that part.
- Hyperdrive caches read queries by default. The app reads its own writes
  inside one request on one connection, so this does not cause stale reads in
  a request; list pages may lag a write by up to the cache TTL (60 s by
  default). Cached responses still count towards the free plan's daily query
  limit (DEPLOYMENT.md).

## Cold starts (Neon scale-to-zero)

On the free plan Neon suspends the compute after **5 minutes** without
connections (this cannot be turned off on the free plan). The first
connection afterwards waits while it starts; Neon describes this as typically
a few hundred milliseconds. **It was not measured here** (no Neon project was
used during this pass).

What the app does about it:

1. **Connect retry with backoff** (`connectWithRetry`): only the connection
   step is retried, never a query, after 250 ms and 750 ms, with a 3-second
   connect timeout per attempt. Transient errors are recognised by SQLSTATE
   class `08`, `57P01-03`, `53300` and socket errors.
2. If the database is still unreachable, the API answers **503
   `DATABASE_UNAVAILABLE` with `Retry-After: 2`** instead of a 500 (tested).
3. The frontend **retries a GET once** after 1.5 s on a 503.
4. Any request pending for more than 2.5 s shows a polite banner: "Waking up
   the server. The first visit after a quiet spell can take a few seconds."
   (`WakeUpNotice`; checked in the browser with an artificially slowed fetch).
5. Uptime monitors should call `GET /health/live`, which never touches the
   database, so monitoring does not keep Neon awake and use up the free
   compute hours (DEPLOYMENT.md).

A first page load after a long idle period will therefore be slower than the
numbers in this document. That is a property of the free plan; to avoid it,
keep the compute awake (uses compute hours) or move to a paid plan.

## Frontend

| Change | Effect (measured from `vite build` output) |
| --- | --- |
| Route-level code splitting: every page except the landing page is its own chunk (`React.lazy` + one shared skeleton) | main bundle 504 → 356 KB, gzip 147 → 110 KB; page chunks 2–23 KB |
| Admin pages (including the dashboard charts) were already lazy (Phase 5) and stay out of donor/NGO bundles | |
| Self-hosted fonts (`@fontsource-variable/inter`, weight axis only) instead of Google Fonts | no third-party CSS or font requests; Latin file 48 KB; `font-display: swap`. (Fraunces, 37 KB, was also self-hosted until the 5 December UI refresh removed it.) |
| `/assets/*` served with `Cache-Control: public, max-age=31536000, immutable` (hashed file names) | repeat visits load no JS/CSS/fonts from the network |
| Images: the only raster image is the Open Graph preview (not loaded by the page); illustrations are inline SVG | |

What remains in the main bundle (estimated from the source map):
`react-dom` about 67%, `react-router` about 11%, app code about 15%. Going
lower would mean replacing React, which is out of scope.

No `preconnect` hint is used: the only other origin is the API, which the app
calls right after its JavaScript loads; a preconnect would add a header-only
connection a few hundred ms earlier at best. Worth revisiting with real
deployed timings.

## Lighthouse

`scripts/lighthouse.mjs` runs Lighthouse 13.7 (mobile form factor, simulated
throttling: the default slow-4G and 4× CPU slowdown) **three times per page
and reports the median**. It measures the **built** site served by
`wrangler dev` with the production static-asset setup (Brotli compression,
`_headers` applied), with the API under `wrangler dev` and the development
database. The donor dashboard is measured signed in as a demo donor with real
demo data (22 unread notifications, past donations).

Final build (4 December 2026, `docs/perf/lighthouse-final.json`):

| Page | Performance | Accessibility | Best practices | FCP | LCP | TBT | CLS |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Landing | 98 | 100 | 100 | 0.8 s | 2.1 s | 100 ms | 0 |
| Login | 97 | 100 | 100 | 0.8 s | 2.5 s | 32 ms | 0 |
| Donor dashboard (signed in) | 98 | 100 | 100 | 0.6 s | 0.6 s | 125 ms | 0.081 |

The run after the accessibility fixes the day before
(`docs/perf/lighthouse-after.json`) scored 99 / 98 / 100 for performance with
lower blocking time (9 / 0 / 31 ms) and no layout shift. The difference is
within normal run-to-run variation on a laptop doing other work; the
dashboard's 0.081 layout shift is below the 0.1 "good" threshold but was not
investigated further.

Fixed during the pass (first run: landing accessibility 95, dashboard flagged):

- **Colour contrast:** the small uppercase terracotta section labels on the
  landing page used `terracotta-600`; now `terracotta-700`.
- **Label in name:** the notification bell (visible badge "9+") and account
  button (visible initials) had `aria-label`s that did not contain the visible
  text. They are now named with visually hidden text and the badge/initials are
  hidden from assistive technology.

Still reported (below 0.9, not affecting the category scores above 98):
"Reduce unused JavaScript" (about 55 KB, mostly React code the landing page
does not execute), "Render-blocking requests" (the single CSS file, about
150 ms estimated) and the informational "Network dependency tree". Inlining
critical CSS would need `unsafe-inline` or hashes in the CSP, which is not
worth it at these scores.

Results: `docs/perf/lighthouse-before.json`, `lighthouse-after.json`, `lighthouse-final.json`.

### After the "Ocean blue" refresh (5 December 2026, later the same day)

Bolder motion (ScrollTrigger, SplitText, the interactive hero scene, page transitions) and the
minimal blue theme. Same method, new production build (`docs/perf/lighthouse-ocean.json`):

| Page | Performance | Accessibility | Best practices | FCP | LCP | TBT | CLS |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Landing | 96 | 100 | 100 | 0.8 s | 0.8 s | 240 ms | 0.003 |
| Login | 100 | 100 | 100 | 0.8 s | 0.8 s | 3 ms | 0.024 |
| Donor dashboard (signed in) | 100 | 100 | 100 | 0.6 s | 1.1 s | 87 ms | 0 |

- Main bundle 493 KB (162.5 KB gzip): ScrollTrigger and SplitText are back (the local scroll
  helper below was replaced, because effects tied to scroll position need ScrollTrigger).
- The landing page's blocking time rose to 240 ms (SplitText measuring the headline, and many
  tweens starting at once); still a 96.
- The first run scored the dashboard's accessibility 96: SplitText had put an `aria-label` on a
  plain `<span>`. The banner now gives screen readers a hidden plain copy and hides the animated
  one; accessibility is back to 100.

### After the first UI refresh (5 December 2026)

The "warm, but modern" refresh (16px base size, Inter-only type, softer
surfaces) moved all animation to GSAP (docs/DESIGN.md "Motion"). Measured the
same way on the new production build (`docs/perf/lighthouse-ui-refresh.json`):

| Page | Performance | Accessibility | Best practices | FCP | LCP | TBT | CLS |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Landing | 99 | 100 | 100 | 0.8 s | 0.8 s | 114 ms | 0.002 |
| Login | 100 | 100 | 100 | 0.8 s | 0.8 s | 8 ms | 0.026 |
| Donor dashboard (signed in) | 100 | 100 | 100 | 0.6 s | 0.6 s | 19 ms | 0.032 |

- **Bundle:** GSAP core and `@gsap/react` add about 29 KB gzip to the main
  bundle (110 → 139 KB). GSAP's ScrollTrigger plugin (about 18 KB gzip more) is
  not used: a 30-line scroll check in `frontend/src/lib/motion.tsx` starts the
  scroll-in animations instead. Dropping the Fraunces font saves one 37 KB
  font download.
- **LCP:** the first try faded the hero in from opacity 0 and the landing
  page's LCP rose to 2.6 s (score 96), because browsers do not count fully
  transparent text as painted. The hero now fades from 1% opacity, which looks
  the same, and LCP is back to 0.8 s.
- These are local, single-laptop numbers like the ones above; run-to-run
  variation is a few points.

## Load test

`scripts/load-test.mjs` uses autocannon. It registers a throwaway donor, adds
an address, runs each scenario for 20 seconds with 10 concurrent connections,
then deletes the account (which also deletes the drafts it created; checked
afterwards: 0 donations left, account anonymized). It refuses to run against
an `https://` or `workers.dev` URL unless forced.

Run against a separate local API instance on the 20,000-donation database with
the per-minute rate limits raised (otherwise it only measures 429s):

| Scenario | Requests | Req/s | p50 | p90 | p99 | Max | Non-2xx | Errors |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Login (`POST /auth/login`) | 702 | 35.1 | 282 ms | 327 ms | 379 ms | 433 ms | 0 | 0 |
| NGO directory search (`GET /organizations?city=…`) | 2,222 | 111.1 | 82 ms | 104 ms | 207 ms | 260 ms | 0 | 0 |
| Create donation draft (`POST /donations`) | 1,229 | 61.5 | 138 ms | 251 ms | 352 ms | 440 ms | 0 | 0 |

How to read this:

- It is **one local `workerd` process and one Postgres** on the same laptop
  as the load generator; each request opens a fresh Postgres connection (no
  Hyperdrive locally). It shows the code holds up under concurrency without
  errors; it is **not** a prediction of Cloudflare's capacity, which runs many
  isolates in many locations.
- Login is deliberately expensive: PBKDF2 (about 7 ms of CPU) plus writing a
  refresh token.
- On the free plans the practical ceiling is the **daily** quota, not
  throughput: 100,000 Worker requests/day and 100,000 Hyperdrive queries/day
  (DEPLOYMENT.md).

Results: `docs/perf/load-local.json`.

## How to reproduce

```bash
# 1. Scaled database (once)
#    create an empty database donation_reuse_perf, then, with DATABASE_URL pointing at it:
npm run db:migrate --workspace backend
npm run db:seed --workspace backend
cd backend && npx tsx scripts/demo-dataset.ts --donations 20000 --donors 3000 --org-scale 10

# 2. Query report (DATABASE_URL = the perf database)
npx tsx scripts/perf-explain.ts my-label          # writes docs/perf/explain-my-label.json

# 3. Lighthouse on the built site
npm run build --workspace frontend
npx wrangler dev --config frontend/wrangler.jsonc --port 8790    # terminal 1
npm run dev --workspace backend                                   # terminal 2 (CORS_ORIGINS must include http://localhost:8790)
node scripts/lighthouse.mjs http://localhost:8790 http://localhost:8787 3

# 4. Load test (separate API with raised limits, on the perf database)
cd backend && npx wrangler dev --port 8788 --var AUTH_RATE_LIMIT_MAX:1000000 --var WRITE_RATE_LIMIT_MAX:1000000 --var PUBLIC_RATE_LIMIT_MAX:1000000
node scripts/load-test.mjs http://localhost:8788 20 10
```

For step 4, the perf database URL was passed with `--var DATABASE_URL:...` on
the command line (local only; never do this with a production connection
string, which would end up in your shell history).
