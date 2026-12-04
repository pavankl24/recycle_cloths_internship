# Security

How the Donate & Reuse platform protects accounts and personal data, what was
checked in the Phase 6 security pass, and the risks that remain. Every claim
below points at the code or test that enforces it.

- [Reporting a problem](#reporting-a-problem)
- [Summary of the Phase 6 pass](#summary-of-the-phase-6-pass)
- [Authorization](#authorization)
- [Privacy rules](#privacy-rules)
- [Sessions and tokens](#sessions-and-tokens)
- [Token storage in the browser](#token-storage-in-the-browser)
- [Passwords](#passwords)
- [Login protection and enumeration](#login-protection-and-enumeration)
- [Input handling](#input-handling)
- [Transport, headers and CORS](#transport-headers-and-cors)
- [Encryption at rest](#encryption-at-rest)
- [Logging](#logging)
- [Data minimization and donor rights](#data-minimization-and-donor-rights)
- [Rate limits and size limits](#rate-limits-and-size-limits)
- [Dependencies and secrets](#dependencies-and-secrets)
- [Residual risks and limitations](#residual-risks-and-limitations)

## Reporting a problem

This is a student project. If you find a vulnerability, please open a private
GitHub security advisory on the repository (Security → Advisories → Report a
vulnerability) rather than a public issue.

## Summary of the Phase 6 pass

| Area | What changed | Enforced / proven by |
| --- | --- | --- |
| Authorization | Route catalog lists all 86 routes with their access policy; a test calls every one without a token, with every wrong role, and as another owner | `backend/src/routes/catalog.ts`, `backend/tests/authz.test.ts` |
| Sessions | 15-minute access JWT + rotating refresh token with reuse detection; token version checked on every request | `backend/src/services/token.service.ts`, `backend/src/middleware/auth.ts` |
| Password change | New `POST /users/me/password`; ends every other session | `auth.service.ts` `changePassword`, `tests/security.test.ts` |
| Login | Lockout after 5 failures per email (15 min), same answer for unknown emails | `auth.service.ts` `login`, migration 009 `auth_throttle` |
| Secrets | `JWT_SECRET` and `DATA_ENCRYPTION_KEY` required and checked for strength; the Worker refuses to serve otherwise | `backend/src/config.ts` |
| Encryption at rest | Phone numbers, street address, landmark and coordinates are AES-256-GCM encrypted | `backend/src/lib/fieldCrypto.ts`, `npm run db:encrypt` |
| Headers | API: CSP `default-src 'none'`, HSTS, nosniff, DENY framing, no-referrer, Permissions-Policy. Site: strict CSP without `unsafe-inline` | `backend/src/index.ts`, `frontend/vite.config.ts` → `dist/_headers` |
| HTTPS | Plain HTTP refused outside local development | `middleware/context.ts` `requireHttps` |
| Logging | Errors logged as a fixed, PII-free shape | `backend/src/lib/log.ts` |
| Donor rights | JSON export and account deletion (anonymization) | `GET /donor/export`, `DELETE /donor/account` |
| Rate limits | Added per-IP limits on public list routes | `middleware/rateLimit.ts` `limitPublic` |
| Database errors | An unreachable database returns a retryable 503 instead of a 500 | `middleware/errorHandler.ts` |
| Dependencies | Direct dependencies pinned to exact versions; `npm audit` reviewed; history scanned for secrets | `package.json` files, `scripts/check-secrets.mjs` |
| Fonts | Google Fonts replaced by self-hosted files (no third-party requests, strict CSP possible) | `frontend/src/main.tsx` |

Test results are recorded in [RELEASE_REPORT.md](RELEASE_REPORT.md).

## Authorization

Three roles: `donor`, `ngo`, `admin`. Admins cannot self-register; the
registration schema only accepts `donor` or `ngo` (`schemas/auth.ts`).

- **Guards.** Each router applies `requireAuth` or `requireRole(...)` before
  validation and handlers (`middleware/auth.ts`).
- **Ownership.** Every query for an owned resource is scoped by the owner
  (`WHERE user_id = $1`, `donor_id = $1`, `org_id = $1`). Someone else's id
  returns **404**, exactly like an id that does not exist, so ids cannot be
  probed. Ids in a body (for example a pickup address in a donation) are
  checked the same way and rejected with 422.
- **Every request re-checks the account.** Besides the JWT signature and
  expiry, `requireAuth` runs one primary-key lookup
  (`SELECT role, status, token_version FROM users WHERE id = $1`). A
  suspended account gets 403 at once; a deleted account, a role change or a
  password change ends existing tokens immediately (401 `SESSION_REVOKED`)
  instead of when they expire. Cost: one indexed query per authenticated
  request (see PERFORMANCE.md).

### The authorization test

`backend/tests/authz.test.ts` runs against the real HTTP stack and database:

1. The route catalog and `app.routes` must match exactly, so a new route
   cannot ship without an access policy.
2. Every non-public route, called with no token and with a forged token, must
   return 401.
3. Every role-restricted route, called with each role that is not allowed,
   must return 403.
4. Every allowed role must get past the guards (never 401/403, never 5xx).
5. Every route marked `owned` is called by another user of the same role
   against real resources of user A (address, accepted donation, pending
   request, pickup slot, notification, complaint target), and must return 404
   (403/422 for ids inside a body). Afterwards the test confirms none of
   A's data changed.

## Privacy rules

| Data | Who can see it | Where enforced |
| --- | --- | --- |
| Donor street address, landmark, coordinates, phone | The donor; the organization that **accepted** the donation, only while the pickup is ahead or under way (ACCEPTED, SCHEDULED, COLLECTED); admins (support) | `donations.repo.ts` `requestForOrg`, `pickups.repo.ts` `pickupsForOrg` |
| Before acceptance | The organization sees the donor's first name, city and PIN code only | same; test "an NGO sees the donor's phone and street only after accepting" |
| NGO registration number, contact phone, document link, street address | The NGO itself and admins. Never in the public directory | `organizations.repo.ts` `PUBLIC_COLUMNS`; test "the public directory never exposes…" |
| Other organizations involved earlier | An NGO never sees which other NGOs a donation went to | `requestForOrg` history filter |

## Sessions and tokens

| Token | Lifetime | Format | Stored on server |
| --- | --- | --- | --- |
| Access | 15 minutes (`ACCESS_TOKEN_TTL_SECONDS`, 60–3600) | HS256 JWT: `sub`, `role`, `tv` (token version), `iat`, `exp` | No |
| Refresh | 24 hours, sliding (`REFRESH_TOKEN_TTL_SECONDS`) | 32 random bytes, base64url | SHA-256 hash only (`refresh_tokens`) |

- **Algorithm pinned.** Verification only accepts HS256, so a token cannot
  choose `alg: none` (tested).
- **Rotation.** `POST /auth/refresh` revokes the presented token and issues a
  new one in the same *family*.
- **Reuse detection.** Presenting a token that was already rotated means it
  was copied: the whole family is revoked and the user must sign in again.
- **Grace window (30 s).** A page reload can race a refresh and present the
  previous token once more. If the replacement has not been used yet, the
  replacement is revoked and a new one issued instead of ending the session.
  The browser also sends at most one refresh at a time (`refreshAccessToken`
  in `frontend/src/lib/api.ts`).
- **Logout** (`POST /auth/logout`) revokes the family. It always answers 204,
  so it cannot be used to test whether a token is valid.
- **Ending all sessions** (`revokeAllSessions`): increments
  `users.token_version` and revokes every refresh token. Used by password
  change and account deletion. Access tokens carrying the old version are
  refused on their next request.
- **JWT secret.** Read from the `JWT_SECRET` secret. `config.ts` rejects a
  missing value, fewer than 32 characters, fewer than 12 distinct characters,
  or obvious placeholders (`change-me`, `secret`, `example`…). Any
  configuration problem makes every request fail with 500 `CONFIG_ERROR` and
  logs which setting is wrong (never its value).
- **Comparisons.** Password hashes and OTP hashes are compared in constant
  time (`lib/password.ts`, `lib/otp.ts`). Refresh tokens are looked up by
  their SHA-256 hash through a unique index, so no secret is compared byte by
  byte in application code.

## Token storage in the browser

- The **access token lives only in memory** (`frontend/src/lib/session.ts`).
  It is never written to any storage and disappears on reload.
- The **refresh token is in `sessionStorage`**: scoped to one tab and cleared
  when the tab closes, which suits shared family phones and cyber cafés.
  Nothing is stored in `localStorage`.
- **Why not an httpOnly cookie?** The site and the API are served from two
  different `*.workers.dev` subdomains. `workers.dev` is on the Public Suffix
  List, so these are different *sites* and the cookie would be a third-party
  cookie, which many browsers block. With a custom domain serving both (for
  example `app.example.org` and `api.example.org`) a `SameSite=Strict;
  HttpOnly; Secure` refresh cookie becomes possible and would be the better
  design; it is listed under future work.
- **What protects `sessionStorage`:** React escapes all rendered text, the
  code base has no `dangerouslySetInnerHTML`, `innerHTML` or `eval`, and the
  site's CSP only allows scripts from its own origin (no inline, no third
  parties). A successful XSS could still read the refresh token; that is the
  accepted trade-off of the cross-site deployment.
- **Known limitation:** duplicating a tab copies `sessionStorage`. Both tabs
  then hold the same refresh token, and the second one to refresh after the
  grace window triggers reuse detection, signing both out. Users simply sign
  in again.

## Passwords

- PBKDF2-HMAC-SHA256 via Web Crypto, random 16-byte salt per user, 256-bit
  output, stored as `pbkdf2_sha256$<iterations>$<hash>` (`lib/password.ts`).
- Minimum 8, maximum 128 characters.
- **Iteration count measured against the Workers Free CPU limit (10 ms per
  request).** Measured in local `workerd` (`wrangler dev`, compatibility date
  2026-11-29) on an AMD Ryzen 7 6800H, median of 7 runs per setting:

  | Iterations | workerd (ms) | Node 24 (ms) |
  | ---: | ---: | ---: |
  | 10,000 | 4 | 1.87 |
  | 20,000 | 7 | 3.42 |
  | 30,000 | 11 | n/a |
  | 50,000 | 19 | 7.41 |
  | 100,000 | 37 | 14.39 |

  **Decision: 20,000 iterations** (about 7 ms), the highest value that leaves
  room for the rest of the request inside 10 ms. The previous default of
  50,000 (about 19 ms) would exceed the limit on the free plan (Error 1102).
  Cloudflare's servers may be faster or slower than this laptop; the number
  is a local measurement, not a production one.
- **This is weaker than OWASP's current guidance for PBKDF2-SHA256** (hundreds
  of thousands of iterations). It is a deliberate free-tier compromise,
  offset by the login lockout and rate limits. On the Workers Paid plan,
  raise `PBKDF2_ITERATIONS` (the runtime caps PBKDF2 at 100,000). Existing
  hashes keep working and are upgraded on each user's next login.
- Hashes created with another iteration count are re-hashed transparently at
  login (`auth.service.ts`).

## Login protection and enumeration

- **Same answer for a wrong password and an unknown email:** 401
  `INVALID_CREDENTIALS`, "Email or password is incorrect." For unknown emails
  the server still runs a full PBKDF2 derivation so timing does not differ
  (tested).
- **Temporary lockout:** 5 failures within 15 minutes for one email pause
  sign-in for that email for 15 minutes (429 `LOGIN_LOCKED`), even with the
  correct password (`LOGIN_MAX_FAILURES`, `LOGIN_LOCK_MINUTES`). The
  `auth_throttle` table is keyed by `HMAC(JWT_SECRET, email)`: it never
  stores emails, and unknown emails are throttled exactly like real ones, so
  a lockout reveals nothing.
- **Per-IP rate limit** on `/auth/register` and `/auth/login`: 10 requests per minute per route (refresh and logout: 120).
- **Trade-off:** an attacker who knows an email can keep that account locked
  by failing on purpose. The lock is temporary and the user can still use
  existing sessions.
- **Residual enumeration:** registering with an email that is taken returns
  409 "An account with this email already exists." A sign-up form has to tell
  people that; the route is rate limited. Accepted risk.
- Suspended accounts learn they are suspended only after giving the correct
  password.

## Input handling

- **Validation:** every JSON body and query string goes through a zod schema
  (`validate()` in `lib/validate.ts`); path ids must be UUIDs (anything else
  is 404) and category ids integers. Enums are strict zod enums. Unknown
  fields are ignored, except password fields on `PUT /users/me`, which are
  rejected so a client cannot believe it changed a password there.
- **SQL:** every value is a bound parameter. The only interpolated fragments
  are constants, `$n` placeholder numbers and column names taken from fixed
  maps (sort orders). `LIKE` searches escape `%` and `_` (`likePattern`).
- **HTML:** React escaping only; no `dangerouslySetInnerHTML`, `innerHTML` or
  `eval` anywhere in the frontend (checked with a code search).
- **CSV exports:** cells starting with `=`, `+`, `-`, `@`, tab or carriage
  return are prefixed with `'` so spreadsheet apps do not run them as
  formulas (`lib/csv.ts`, tested).
- **Errors:** always `{ "error": { "code", "message", "details"? } }`, never a
  stack trace or SQL text.

## Transport, headers and CORS

**API** (`backend/src/index.ts`, tested):

| Header | Value |
| --- | --- |
| Content-Security-Policy | `default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'` (it only serves JSON/CSV) |
| Strict-Transport-Security | `max-age=63072000; includeSubDomains` |
| X-Content-Type-Options | `nosniff` |
| X-Frame-Options | `DENY` |
| Referrer-Policy | `no-referrer` |
| Permissions-Policy | camera, microphone, geolocation, payment, usb disabled |

Outside `ENVIRONMENT=development` a plain-HTTP request gets 403
`HTTPS_REQUIRED` (Cloudflare serves `workers.dev` over HTTPS).

**Website** (`frontend/vite.config.ts` writes `dist/_headers`, which Workers
Static Assets applies):

```
Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self';
  img-src 'self' data:; font-src 'self'; connect-src 'self' <API origin>;
  worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'self';
  form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests
```

plus HSTS, `nosniff`, `X-Frame-Options: DENY`,
`Referrer-Policy: strict-origin-when-cross-origin`, a restrictive
`Permissions-Policy` and `Cross-Origin-Opener-Policy: same-origin`. There is
no `unsafe-inline`: the built `index.html` contains a single external module
script and no inline styles; fonts are self-hosted. `connect-src` names the
exact API origin taken from `VITE_API_URL` at build time.

**CORS:** only the exact origins in `CORS_ORIGINS` receive
`Access-Control-Allow-Origin`. `*`, paths and (outside development) `http://`
origins are rejected at startup (tested).

## Encryption at rest

Neon encrypts its storage, but anyone with database access (a leaked
connection string, a backup, a support session) would still read plaintext.
So the most sensitive fields are encrypted by the application:

| Encrypted (AES-256-GCM) | Kept in plaintext, and why |
| --- | --- |
| `users.phone`, `organizations.contact_phone`, `phone_otps.phone` | `email` — needed to look up the account at login (unique index) |
| `addresses.line1`, `landmark`, `lat`, `lng` | `city`, `pincode` — needed for filtering, matching and KPIs; coarse location only |
| | Names — shown on almost every screen; low sensitivity on their own |

- **Format:** `enc:v1:<keyId>:<iv>:<ciphertext>` (base64url). A random 96-bit
  IV per value; the key id (first 4 bytes of the key's SHA-256) is bound as
  additional authenticated data, so a value cannot be moved under another
  key id. Plaintext rows from before Phase 6 are still readable until
  `npm run db:encrypt` converts them.
- **Key:** `DATA_ENCRYPTION_KEY`, 32 random bytes (base64), set as a Worker
  secret. Generate it on your own machine:
  `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`.
  **Keep a copy in a password manager:** without it the encrypted fields
  cannot be recovered.
- **Key rotation:**
  1. Generate a new key.
  2. `npx wrangler secret put DATA_ENCRYPTION_KEY_PREVIOUS --env production`
     (paste the **old** key), then
     `npx wrangler secret put DATA_ENCRYPTION_KEY --env production` (paste
     the **new** key). The Worker now writes with the new key and reads both.
  3. Re-encrypt existing rows from your terminal, with both keys and the
     direct Neon connection string in your shell environment:
     `npm run db:encrypt --workspace backend`. It only touches values not
     already under the current key and is safe to re-run.
  4. `npx wrangler secret delete DATA_ENCRYPTION_KEY_PREVIOUS --env production`.
- Because each value has its own IV, two equal phone numbers have different
  ciphertexts; comparisons (for example "did the phone change?") happen after
  decryption in the application.

## Logging

`lib/log.ts` writes one JSON line per event. Database errors are reduced to
SQLSTATE code, constraint, table and routine (Postgres error *messages* can
contain the offending values, such as an email in a unique violation).
Other errors keep their name and the first 160 characters of the first line.
Request logs contain the method and the route **pattern** (`/donations/:id`),
never the URL, query string, body, headers or tokens.

Phone numbers are not logged: the development SMS sender prints only the last
3 digits, and only when `ENVIRONMENT=development`; Twilio failures log the
HTTP status only. Passwords, tokens and addresses are never passed to the
logger.

## Data minimization and donor rights

- We collect what a pickup needs: name, email (login), mobile number (the NGO
  calls to coordinate) and a pickup address. Coordinates are optional. No
  date of birth, ID documents, photos or payment data are collected. NGO
  verification uses the NGO Darpan ID and an optional document **link**; no
  files are uploaded or stored.
- **Export:** `GET /donor/export` returns the account, addresses (decrypted),
  donations with items and history, ratings, complaints and notifications as
  a JSON attachment (`Cache-Control: no-store`). "Download my data" on the
  donor profile page.
- **Delete:** `DELETE /donor/account` (password + typing `DELETE`):
  - refused (409 `ACTIVE_DONATIONS`) while a donation is requested, accepted,
    scheduled or disputed, because an NGO still needs the contact details;
  - deletes drafts, notifications, OTP codes, refresh tokens and the donor
    profile; deletes addresses not used by any donation;
  - for addresses used by past donations: street, landmark and coordinates are
    replaced, city and PIN code kept (area-level impact statistics);
  - clears free-text notes and rating comments the donor wrote;
  - anonymizes the account row (name "Deleted donor", unique placeholder
    email, no phone, unusable password, status `deleted`) and ends all
    sessions. The email can be used to register again.
  - Kept: donation records, item categories and quantities, status history,
    and complaints (needed for dispute records), linked to the anonymized
    account.
- Shared **demo accounts** (`users.demo_account`) cannot change their
  password or be deleted, so a reviewer cannot lock others out.

## Rate limits and size limits

| Scope | Limit | Keyed by |
| --- | --- | --- |
| `/auth/register`, `/auth/login` | 10 / minute / route | IP (`CF-Connecting-IP`) |
| `/auth/refresh`, `/auth/logout` | 120 / minute / route (every page load refreshes once; many users can share an IP; refresh tokens are unguessable) | IP |
| Public reads: `/organizations`, `/organizations/:id`, `/categories`, `/stats/public` | 120 / minute | IP |
| Every POST/PUT/PATCH/DELETE after login | 60 / minute per router | user id |
| OTP | 1 per 60 s, 5 per hour, 5 wrong tries per code | user id (database) |
| Login failures | 5 per 15 minutes per email, then 15-minute lock | HMAC of email (database) |
| Request body | 32 KB (413 `PAYLOAD_TOO_LARGE`) | per request |
| Pages | `pageSize` max 50 (lists), CSV exports max 5,000 rows, NGO pickups 200 | per request |

The per-minute limits live in each Worker isolate's memory, so they are
best-effort: Cloudflare runs many isolates. The login lockout and OTP limits
are in the database and therefore global. For a hard global limit, add a
Cloudflare WAF rate-limiting rule (the free plan includes one rule).

## Dependencies and secrets

- **Pinned versions:** every direct dependency uses an exact version (add
  new ones with `npm install --save-exact`); `package-lock.json` pins the rest. CI
  installs with `npm ci`.
- **No unused dependencies:** each declared package was checked for use.
- **`npm audit` (3 December 2026):** 3 high-severity findings, all one
  advisory: `ws` 8.0.0–8.22.2, memory exhaustion via unbounded pong responses
  ([GHSA-37g9-w4hg-h9qr](https://github.com/advisories/GHSA-37g9-w4hg-h9qr)),
  reached through `wrangler` → `miniflare` → `ws@8.21.0` (pinned exactly by
  miniflare). **Accepted:** it is only used by the local development simulator
  (`wrangler dev`, bound to localhost) and is not part of the deployed Worker.
  npm's suggested fix downgrades wrangler to v3, which would be worse. An npm
  `overrides` entry did not take effect without regenerating the whole
  lockfile, so it was not kept. Re-check when wrangler updates miniflare.
- **Secrets scan:** `node scripts/check-secrets.mjs` checks that no `.env` /
  `.dev.vars` file is tracked and scans every tracked file and every added
  line in git history for private keys, database URLs with passwords,
  GitHub/AWS/Twilio/Slack tokens and assignments of known secret variables.
  `--self-test` proves the rules still fire. Result: nothing found (CI runs it
  on every push).
- **Where secrets live:** production secrets are Worker secrets
  (`wrangler secret put`) and GitHub Actions secrets, never files in the
  repository. Locally they are in the git-ignored `backend/.env`.

## Residual risks and limitations

- PBKDF2 at 20,000 iterations is below current OWASP guidance (free-tier CPU
  limit); see [Passwords](#passwords).
- The refresh token in `sessionStorage` can be read by script running on the
  site. Mitigated by the strict CSP and React escaping; removed entirely by
  the custom-domain cookie design.
- In-memory rate limits are per isolate (best effort).
- An attacker can lock a known email out of sign-in for 15 minutes at a time.
- Registration reveals whether an email is registered (409).
- Admins can read donor contact details for support; admin actions on
  organizations, donations, complaints and categories are recorded in the
  audit log, but admin *reads* are not logged.
- No multi-factor authentication for admins (future work).
- Backups and point-in-time restore are Neon's (6 hours on the free plan).
  Encrypted fields stay encrypted in backups.
