# Deployment

How to put the Donate & Reuse platform online on free plans: **Neon**
(PostgreSQL), **Cloudflare Hyperdrive** (connection pooling), a **Cloudflare
Worker** for the API and an **assets-only Cloudflare Worker** (Workers Static
Assets, Cloudflare's recommended way to host a single-page app) for the
website.

> Cloudflare, Neon and Hyperdrive change over time. The commands and limits
> below were checked against their official documentation on **3 December
> 2026**. If something differs, follow the current docs.

> **Status:** this runbook has not been executed yet. The configuration was
> validated locally (`wrangler deploy --dry-run` for both Workers, migrations
> and seeds against an empty PostgreSQL database, the built site served by
> `wrangler dev`), but no Cloudflare or Neon resources have been created.

```mermaid
flowchart LR
  B["Browser"] -->|HTTPS| W["donation-reuse-web<br/>(static assets Worker)"]
  B -->|"HTTPS + JSON (CORS)"| A["donation-reuse-api<br/>(Worker, Hono)"]
  A -->|binding HYPERDRIVE| H["Hyperdrive<br/>(pool + query cache)"]
  H -->|TLS| N[("Neon PostgreSQL<br/>(scales to zero)")]
  C["Cron: hourly"] --> A
```

- [Before you start](#before-you-start)
- [Runbook](#runbook) (steps 1–12)
- [Environment variables](#environment-variables)
- [Monitoring, logs and errors](#monitoring-logs-and-errors)
- [Rollback](#rollback)
- [Preview environment (optional)](#preview-environment-optional)
- [Free-tier limits and what happens when you hit them](#free-tier-limits-and-what-happens-when-you-hit-them)

## Before you start

- Node.js 24 and Git installed; `npm ci` run once in the repository root.
- Free accounts: **Cloudflare**, **Neon**, **GitHub** (for CI).
- A password manager to keep three values: `JWT_SECRET`,
  `DATA_ENCRYPTION_KEY` and the admin password. **Losing
  `DATA_ENCRYPTION_KEY` makes every stored phone number and street address
  unreadable.**
- Never paste connection strings, tokens or passwords into chats, issues or
  files in the repository. Every command below either reads them at a hidden
  prompt or pipes them straight into Cloudflare.

All commands are for **PowerShell** in the repository root unless a step says
`cd`.

## Runbook

### 1. Create the Neon project

1. In the Neon console, create a project (for example `donation-reuse`).
   - **Postgres version:** the default (18) is fine; the app is tested on 18
     in CI and 19 locally.
   - **Region:** the one closest to your users in the list Neon offers.
2. Note the database name (default `neondb`).
3. Open **Connect** and copy the connection string with **connection pooling
   turned off** (the *direct* string: its host does **not** contain
   `-pooler`). Hyperdrive does the pooling; Neon's documentation recommends
   the direct string for Hyperdrive. It looks like
   `postgresql://<user>:<password>@ep-xxxx.<region>.aws.neon.tech/neondb?sslmode=require&channel_binding=require`.
   Keep it in your password manager.

### 2. Log in to Cloudflare from the terminal

```powershell
npx wrangler login
```

```powershell
npx wrangler whoami
```

In the Cloudflare dashboard, open **Workers & Pages** once and note your
**workers.dev subdomain** (shown on the overview page). Your URLs will be:

- API: `https://donation-reuse-api.<subdomain>.workers.dev`
- Website: `https://donation-reuse-web.<subdomain>.workers.dev`

### 3. Generate the secrets on your machine

Run each line, copy the output into your password manager, then clear the
screen (`Clear-Host`).

```powershell
node -e "console.log('JWT_SECRET=' + require('crypto').randomBytes(48).toString('base64url'))"
```

```powershell
node -e "console.log('DATA_ENCRYPTION_KEY=' + require('crypto').randomBytes(32).toString('base64'))"
```

Also choose a strong admin password (12+ characters) and store it.

### 4. Create the Hyperdrive configuration

This reads the Neon direct string at a hidden prompt, so it is not shown or
saved in your PowerShell history:

```powershell
$s = Read-Host "Neon DIRECT connection string" -AsSecureString; $neon = [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)); npx wrangler hyperdrive create donation-reuse-db --connection-string="$neon"; Remove-Variable s, neon
```

Wrangler prints the new configuration with an **`id`**. The id is not a
secret. Open `backend/wrangler.jsonc` and replace
`REPLACE_WITH_PRODUCTION_HYPERDRIVE_ID` (in `env.production.hyperdrive`) with
it.

### 5. Create the tables and the first admin (migrate + production seed)

Prepare this PowerShell window with the production values (hidden prompts;
`backend/.env` is ignored while `DATABASE_URL` is set):

```powershell
. .\scripts\set-prod-env.ps1
```

Check what would run, then run it:

```powershell
npm run db:migrate --workspace backend -- --dry-run
```

```powershell
npm run db:migrate --workspace backend
```

Create the first admin and the item categories (production seed: nothing
else). Replace the email with yours; the password is asked for hidden:

```powershell
$env:ADMIN_EMAIL = "you@example.org"; $s = Read-Host "Admin password (12+ chars)" -AsSecureString; $env:ADMIN_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)); npm run db:seed --workspace backend; Remove-Item Env:ADMIN_PASSWORD; Remove-Variable s
```

Both commands are safe to run again: applied migrations are skipped (and a
migration file edited after it was applied stops the run), existing accounts
and categories are left unchanged.

Keep this window open for step 11 (demo accounts) or run `Clear-ProdEnv`.

### 6. Deploy the API Worker

```powershell
cd backend; npx wrangler deploy --env production; cd ..
```

The first deploy creates the Worker `donation-reuse-api`. Until step 7 is
done, every request answers `500 CONFIG_ERROR` (the Worker refuses to run
without its secrets).

### 7. Set the API secrets

Each command pipes the value straight into Cloudflare; nothing is displayed.
Paste the value from your password manager at the hidden prompt:

```powershell
$s = Read-Host "JWT_SECRET" -AsSecureString; [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)) | npx wrangler secret put JWT_SECRET --config backend/wrangler.jsonc --env production; Remove-Variable s
```

```powershell
$s = Read-Host "DATA_ENCRYPTION_KEY" -AsSecureString; [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)) | npx wrangler secret put DATA_ENCRYPTION_KEY --config backend/wrangler.jsonc --env production; Remove-Variable s
```

Only if you use real SMS (paid): `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`
and `TWILIO_FROM` the same way, and set `SMS_PROVIDER` to `"twilio"` in
`wrangler.jsonc`.

Check:

```powershell
npx wrangler secret list --config backend/wrangler.jsonc --env production
```

```powershell
curl.exe -s https://donation-reuse-api.<subdomain>.workers.dev/health
```

Expected: `{"status":"ok", ... "database":{"status":"ok", ...}}`. The first call
after Neon has been idle can take a few seconds.

### 8. Point CORS at the website

In `backend/wrangler.jsonc`, `env.production.vars.CORS_ORIGINS`: replace
`REPLACE_WITH_YOUR_SUBDOMAIN` so it is exactly your website origin, for example
`https://donation-reuse-web.<subdomain>.workers.dev` (no trailing slash, no
`*`; the Worker refuses to start otherwise). Redeploy:

```powershell
cd backend; npx wrangler deploy --env production; cd ..
```

### 9. Build and deploy the website

The API URL is compiled into the site and into its Content-Security-Policy:

```powershell
$env:VITE_API_URL = "https://donation-reuse-api.<subdomain>.workers.dev"; $env:VITE_SITE_URL = "https://donation-reuse-web.<subdomain>.workers.dev"; npm run build --workspace frontend
```

```powershell
cd frontend; npx wrangler deploy --env production; cd ..
```

Open the website URL. Check that `frontend/dist/_headers` contains your API
origin in `connect-src`.

### 10. Continuous deployment from GitHub (optional but recommended)

`.github/workflows/ci.yml` runs on every push: install, typecheck, lint,
secret scan, tests against PostgreSQL 18, build. On a push to `main` that
passes, it deploys both Workers. To enable deployment:

1. Cloudflare dashboard → **My Profile → API Tokens → Create Token** → use the
   **"Edit Cloudflare Workers"** template, limited to your account.
2. GitHub repository → **Settings → Secrets and variables → Actions**:
   - **Secrets:** `CLOUDFLARE_API_TOKEN` (the token), `CLOUDFLARE_ACCOUNT_ID`
     (Cloudflare dashboard → Workers & Pages → Account details).
   - **Variables:** `API_URL` = `https://donation-reuse-api.<subdomain>.workers.dev`,
     `SITE_URL` = `https://donation-reuse-web.<subdomain>.workers.dev`.
3. Commit the `wrangler.jsonc` changes from steps 4 and 8 and push to `main`.

Without these settings the deploy job is skipped with a notice; tests still
run. Migrations are **not** run by CI on purpose: run step 5 yourself before
pushing code that needs a new migration (migrations here only add things, so
the old code keeps working against the newer schema).

### 11. Demo accounts for reviewers (optional)

Creates fictional demo organizations, two demo donors, five donations in
different states and, if you give a demo-admin password, a demo admin. Every
one of these accounts is flagged as a demo account: its password cannot be
changed and it cannot be deleted from the app. Use passwords you do not use
anywhere else; you will share them with reviewers.

In the window prepared in step 5:

```powershell
$s = Read-Host "DEMO_PASSWORD for demo donors and NGOs (8+ chars)" -AsSecureString; $env:DEMO_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)); $s = Read-Host "DEMO_ADMIN_PASSWORD (12+ chars)" -AsSecureString; $env:DEMO_ADMIN_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)); npm run db:seed:demo --workspace backend; Remove-Item Env:DEMO_PASSWORD, Env:DEMO_ADMIN_PASSWORD; Remove-Variable s
```

Optional, for a populated admin dashboard (300 fictional donations over 12
weeks; accounts in it cannot log in):

```powershell
npm run db:demo --workspace backend
```

Remove that dataset again with `npm run db:demo --workspace backend -- wipe`.

Demo logins (password = the `DEMO_PASSWORD` / `DEMO_ADMIN_PASSWORD` you chose):

| Role | Email |
| --- | --- |
| Donor | `demo.donor.kavya@example.com` |
| NGO (verified) | `demo.neemtree@example.org` |
| Admin | `demo.admin@example.org` |

Then run `Clear-ProdEnv` or close the window.

### 12. Custom domain (optional)

Requires a domain whose DNS is on Cloudflare. In the dashboard open each Worker
→ **Settings → Domains & Routes → Add → Custom domain** (for example
`app.example.org` for the website and `api.example.org` for the API). Then:

1. Set `CORS_ORIGINS` to `https://app.example.org` (step 8) and redeploy the API.
2. Rebuild the website with `VITE_API_URL=https://api.example.org` and
   `VITE_SITE_URL=https://app.example.org` and deploy it (step 9); update the
   GitHub variables (step 10).
3. With both on one site, the refresh token could move to an `HttpOnly;
   SameSite=Strict` cookie (SECURITY.md, "Token storage"); that is a code
   change, not a setting.

### Smoke test after every deployment

On a phone **and** a laptop:

1. `GET /health/live` → `{"status":"ok"}`; `GET /health` → database `ok`.
2. Website loads over HTTPS; reload on a deep link (e.g. `/organizations`)
   still works (SPA fallback).
3. Browser developer tools → Console: no CSP or CORS errors.
4. Register a donor, log out, log in.
5. Create a donation draft, add an address, send it to a verified NGO.
6. Log in as the NGO, accept, propose a slot; as the donor, accept the slot.
7. Log in as the admin: KPI dashboard loads; download a CSV.
8. Response headers on the website include `content-security-policy` and
   `strict-transport-security`.

The full checklist with the reviewer flow is in
[SUBMISSION_CHECKLIST.md](SUBMISSION_CHECKLIST.md).

## Environment variables

"Worker var" = `vars` in `backend/wrangler.jsonc` (per environment, not
secret). "Worker secret" = `npx wrangler secret put NAME --env <env>`.
"Script env" = set in the terminal when running `db:*` scripts against a
remote database (locally: `backend/.env`).

| Name | Where it is set | Example | Required |
| --- | --- | --- | --- |
| `HYPERDRIVE` (binding) | `wrangler.jsonc` `hyperdrive` id per environment | id printed by `wrangler hyperdrive create` | Required (production) |
| `DATABASE_URL` | Script env; local `backend/.env` (the Worker uses it only when there is no Hyperdrive binding) | `postgresql://…neon.tech/neondb?sslmode=require` | Required for scripts / local |
| `JWT_SECRET` | Worker secret; local `.env` | 48 random bytes, base64url (step 3) | Required |
| `DATA_ENCRYPTION_KEY` | Worker secret; script env for `db:seed:demo` / `db:encrypt`; local `.env` | 32 random bytes, base64 | Required |
| `DATA_ENCRYPTION_KEY_PREVIOUS` | Worker secret + script env, only during a key rotation | the old key | Optional |
| `ENVIRONMENT` | Worker var | `production` / `preview` / `development` | Required (defaults to `development`) |
| `CORS_ORIGINS` | Worker var | `https://donation-reuse-web.<sub>.workers.dev` | Required |
| `PBKDF2_ITERATIONS` | Worker var; script env | `20000` | Optional (20000) |
| `ACCESS_TOKEN_TTL_SECONDS` | Worker var | `900` | Optional (900) |
| `REFRESH_TOKEN_TTL_SECONDS` | Worker var | `86400` | Optional (86400) |
| `AUTH_RATE_LIMIT_MAX` / `_WINDOW_SECONDS` | Worker var | `10` / `60` | Optional |
| `WRITE_RATE_LIMIT_MAX` / `_WINDOW_SECONDS` | Worker var | `60` / `60` | Optional |
| `PUBLIC_RATE_LIMIT_MAX` / `_WINDOW_SECONDS` | Worker var | `120` / `60` | Optional |
| `LOGIN_MAX_FAILURES` / `LOGIN_LOCK_MINUTES` | Worker var | `5` / `15` | Optional |
| `REQUEST_EXPIRY_DAYS` | Worker var | `5` | Optional (5) |
| `SMS_PROVIDER` | Worker var | `console` or `twilio` | Optional (`console`) |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM` | Worker secrets | from Twilio | Only with `twilio` |
| `OTP_DEV_ECHO` | Worker var | `false` (must be false outside development) | Optional |
| `EMAIL_NOTIFICATIONS` | Worker var | `false` (stub only) | Optional |
| `APP_VERSION` | Set by CI at deploy (`--var APP_VERSION:<commit>`) | git SHA | Optional (`dev`) |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` | Script env for `db:seed` only | `you@example.org` | Required for `db:seed` |
| `DEMO_PASSWORD` | Script env for `db:seed:demo` only | 8+ chars | Required for `db:seed:demo` |
| `DEMO_ADMIN_PASSWORD` | Script env for `db:seed:demo` only | 12+ chars | Optional |
| `VITE_API_URL` | Website build env (`frontend/.env` locally, GitHub variable `API_URL` in CI) | `https://donation-reuse-api.<sub>.workers.dev` | Required for production builds |
| `VITE_SITE_URL` | Website build env (GitHub variable `SITE_URL`) | `https://donation-reuse-web.<sub>.workers.dev` | Optional |
| `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` | GitHub Actions secrets | token from the "Edit Cloudflare Workers" template | Required for CI deploys |

Templates: `backend/.env.example`, `frontend/.env.example`.

## Monitoring, logs and errors

- **Uptime check:** point a free uptime monitor (any service that sends an
  HTTPS GET every few minutes) at **`/health/live`**. It never touches the
  database. Do **not** monitor `/health` every few minutes: each call wakes
  Neon, which would keep the compute running around the clock and use up the
  free plan's monthly compute hours (see limits below). Check `/health`
  manually or at most every few hours.
- **Logs:** `observability.enabled` is on, so logs appear under the Worker →
  **Observability / Logs** in the dashboard. Live tail from a terminal:
  `npx wrangler tail donation-reuse-api`.
- **What gets logged:** one JSON line per error with the event name, HTTP
  method, route pattern and a reduced error (SQLSTATE code, constraint, table;
  or error name and first line). No request bodies, tokens, passwords, phone
  numbers, addresses or query strings (SECURITY.md, "Logging").
- **Useful events to filter on:** `unhandled_error`, `database_unavailable`,
  `health_db_unreachable`, `password_rehash_failed`, `donor_account_deleted`.
  `Invalid configuration:` lines mean a secret or var is wrong.

## Rollback

**Code (Workers):** Cloudflare keeps previous versions of each Worker.

```powershell
npx wrangler deployments list --config backend/wrangler.jsonc --env production
```

```powershell
npx wrangler rollback --config backend/wrangler.jsonc --env production
```

`wrangler rollback` without an id returns to the previous version; pass a
version id from the list to choose one. Same for the website with
`--config frontend/wrangler.jsonc`. Rolling back the code does **not** change
secrets, the database or the Hyperdrive binding.

**Database:** migrations are forward-only and, in this project, additive. To
undo a bad migration, write a new migration that reverses it. To recover
data, use Neon's restore (on the free plan the restore window is **6 hours**):
restore the branch to a time before the problem, or create a branch at that
time and copy what you need. Take a manual backup before risky changes:
`pg_dump "<direct connection string>" > backup.sql`.

**Secrets:** to replace a leaked `JWT_SECRET`, put a new value (step 7); every
user is signed out. To rotate `DATA_ENCRYPTION_KEY`, follow SECURITY.md
"Key rotation" exactly (data must be re-encrypted).

## Preview environment (optional)

A second, separate copy for testing before production:

1. In Neon, create a **branch** of the project (for example `preview`) and copy
   its direct connection string.
2. `npx wrangler hyperdrive create donation-reuse-db-preview --connection-string="…"`
   (hidden prompt as in step 4) and put the id in `env.preview.hyperdrive`.
3. Replace the subdomain placeholder in `env.preview.vars.CORS_ORIGINS`.
4. Migrate/seed the branch (step 5 with its string), deploy with
   `--env preview` (steps 6–9, using `donation-reuse-api-preview` /
   `donation-reuse-web-preview`), and set its secrets with `--env preview`.
   Use **different** secrets from production.

Preview and production each use one Cron Trigger; the free plan allows five
per account.

## Free-tier limits and what happens when you hit them

From the providers' documentation as of 3 December 2026. Check the current
pages before relying on them.

| Service | Limit (free) | What happens when exceeded | How this app stays inside |
| --- | --- | --- | --- |
| Workers requests | 100,000 requests/day (resets 00:00 UTC) | further requests fail with Cloudflare error 1027 until the reset | the website is static assets (static asset requests are free and unlimited); only API calls count |
| Workers CPU time | 10 ms per request | the request fails with error 1102 | PBKDF2 tuned to ~7 ms (SECURITY.md); other routes use far less |
| Workers memory | 128 MB per isolate | the request fails | streaming CSV exports, capped page sizes |
| Subrequests | 50 per request | further fetches in that request fail | the API makes at most one (Twilio, when enabled) |
| Worker size | 3 MB compressed | deploy is rejected | API bundle ≈ 239 KB gzipped (`wrangler deploy --dry-run`) |
| Cron Triggers | 5 per account | deploy is rejected | one per environment |
| Hyperdrive | 10 configurations; about 20 connections to the database; **100,000 queries/day** (resets 00:00 UTC; cached responses count) | queries fail with an error until the reset | one API request uses about 2–5 queries (one is the session check), so roughly 20,000–50,000 API requests/day |
| Neon compute | **100 CU-hours per project per month**, up to 2 CU; scales to zero after 5 idle minutes (cannot be disabled on free) | the compute is **suspended until the next billing period**: the API answers 503 `DATABASE_UNAVAILABLE` | scale-to-zero, uptime checks on `/health/live` only |
| Neon storage | 1 GB per project | writes fail; reads keep working | no file uploads; history and notifications are small rows |
| Neon data transfer | 5 GB per month | transfer is limited until the next period | paginated JSON, CSV capped at 5,000 rows |
| Neon branches / restore | 10 branches; 6-hour restore window | | |
| Workers Logs | daily volume allowance and short retention on the free plan | logs beyond the allowance are dropped | errors only, one line each |

What users see: when Neon is waking up they get the "Waking up the server…"
banner and an automatic retry; when a quota is exhausted, the API answers with
an error until the quota resets (Cloudflare daily limits reset at 00:00 UTC,
Neon compute at the start of the next billing month).
