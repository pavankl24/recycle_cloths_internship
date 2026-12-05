# Decisions and assumptions

Decisions made without asking, recorded per phase. Items that a later phase changed are marked.
This content was moved here from the README in Phase 6.

## Assumptions (Phase 1)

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
5. *(Phase 6 adds `deleted` for anonymized donor accounts.)* **User status** is `active | suspended`. Suspended users cannot log in or use `/users/me`.
   Suspension tooling is planned for Phase 4.
6. **`addresses` has an extra `user_id` owner column** so later phases can authorize address access.
   `organizations` and `users` also have `created_at` / `updated_at` columns that the brief did not
   list.
7. **`scheduled_slot` and `proposed_slot` are `TSTZRANGE`** (a time window), not a single timestamp.
8. **The salt is stored in `users.salt` and the iteration count inside `password_hash`**, so the
   work factor can be tuned without a migration.
9. **Default PBKDF2 iterations are 50,000** *(Phase 6: changed to 20,000 after measuring CPU time in workerd; see SECURITY.md)* to fit the Workers Free 10 ms CPU budget. See
   [tuning](SECURITY.md#passwords).
10. **Register logs the user in** (returns a token) to save a step for users.
11. *(Superseded in Phase 6: 15-minute access tokens with rotating refresh tokens and server-side revocation; see SECURITY.md.)* **JWTs are stateless with an 8-hour lifetime.** There are no refresh tokens or server-side
    revocation in Phase 1. `/users/me` re-checks the account on each call.
12. *(Phase 6: the access token now lives in memory only and the refresh token in `sessionStorage`.)* **The JWT lives in `sessionStorage`**, not a cookie, because Pages and Workers are on different
    sites. See [Security notes](SECURITY.md#token-storage-in-the-browser).
13. **Rate limiting is in-memory per isolate**, which is "basic" as the brief asks. A WAF rule is the
    production backstop.
14. **`/dashboards/:role` placeholder endpoints** exist so the role guard is exercised end to end.
    They carry no real data.
15. *(Phase 6: passwords now change through `POST /users/me/password`.)* **`PUT /users/me` edits only name, phone and password.** Email and role changes are out of scope.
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
15. *(Superseded in Phase 6: fonts are self-hosted.)* **Fonts** load from Google Fonts (Fraunces and Inter), the one external request the frontend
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

## Assumptions (Phase 3)

1. **The migration is `006_donation_requests.sql`, not "0003".** Migrations 001–005 already exist and
   the runner applies files in name order, so the new one takes the next number. Old migrations are
   unchanged.
2. **Some schema rules were already in place**, so 006 only adds what was missing:
   - `donation_items.condition` (new | like_new | good | fair) since 002.
   - The `status_history (donation_id, created_at)` index since 002.
   - `donations (donor_id)` / `(org_id)` are replaced by `(donor_id, status)` / `(org_id, status)`.
3. **"Active category" is enforced by a trigger.** A CHECK can't read another table, so a trigger
   rejects inserts of inactive categories. The API checks too and returns a friendly 422.
4. **Schema changes 006 needed beyond the brief:**
   - `status_history.reason`, to store reject/cancel reasons and the accept note.
   - `'expired'` as a `collection_requests` status.
   - A unique (`donation_id`, `category_id`, `condition`) constraint.
   - `donations.org_id` may now be NULL for `CANCELLED` too (a draft can be cancelled before an NGO
     is chosen).
5. **JSON field names are camelCase** (`orgId`, `pickupAddressId`, `preferredNote`), like the rest
   of the API. `GET /organizations/suggest` accepts both `donationId` and `donation_id`.
6. **The pickup address is optional while drafting.** The wizard saves the draft after step 1,
   before an address is chosen. An address is required to send the request.
7. **Creating a draft writes the first timeline entry** (`NULL → DRAFT`). It isn't a transition
   (nothing existed before), but it makes the timeline start at "Donation started".
8. **Error statuses follow Phase 2:**
   - A donation you can't access returns 404.
   - A legal move made by the wrong party (a donor "accepting", an NGO "cancelling") returns 403.
   - A move that isn't in the map returns 409.
   - The map is checked before the party, so the owner always gets the 409 for an illegal move.
   - Admins can't change donations in this phase (403).
9. **"Choose a NEW NGO" means any organization this donation hasn't been sent to before**
   (`409 ORG_ALREADY_TRIED`). Suggestions leave those organizations out, and the request rows keep
   the full history.
10. **Rejected and expired donations stay** until the donor re-sends them. The map has no
    `REJECTED/EXPIRED → CANCELLED`, so they can't be cancelled or deleted. An "archive" action could
    come later. Their pickup address may be archived meanwhile; re-sending still uses it.
11. **What an NGO sees:**
    - The NGO only ever sees its own part of a donation: its request, and the timeline from when it
      received the request until it was closed.
    - If the donor re-sends to someone else, the first NGO never learns who.
    - Before accepting it sees the donor's first name, the items, the donor's note and the pickup
      area (city + PIN code).
    - After accepting it also sees the donor's full name, street address, landmark and phone.
    - If the donor later cancels, those details are hidden again.
12. **The donor never sees an NGO's private fields** (phone, contact person, registration number,
    document, street address), only the public directory fields. Phase 4's pickup scheduling is where
    contact between the two would happen.
13. **Suggestion ranking:**
    - An organization "serves" the pickup city if it's based there or lists it in
      `service_cities`. Organizations based in the city rank first.
    - Category matching works like the directory filter: an NGO that accepts "Clothes" matches
      "Kids", and a donor's "Clothes (mixed)" matches an NGO that accepts "Kids".
    - The list is capped at 30, with no paging.
14. **The NGO inbox has five tabs.** The brief lists New / Accepted / Rejected / Expired; a
    **Cancelled** tab was added so an NGO can see requests the donor withdrew.
15. **Expiry runs both ways:**
    - The Cron Trigger runs every 15 minutes, and a lazy check runs before donation and request
      reads (scoped to that donor or organization, so it stays cheap).
    - Each overdue request expires in its own transaction. One that was answered in the meantime is
      skipped, because the lock makes it see the new status.
    - `REQUEST_EXPIRY_DAYS` (1–30, default 5) is a Wrangler var.
16. **Tests run against real PostgreSQL**, not mocks: locking, the partial unique index and the
    trigger are what's being tested.
    - `npm test` uses `DATABASE_URL` from `backend/.env`.
    - It creates users with `@example.test` emails and deletes them afterwards.
    - There are 57 tests, including two-connection races (double accept, accept vs cancel, two
      simultaneous sends).
17. **Demo data:**
    - The seed adds a second verified Bengaluru NGO (*Anchor Lane Welfare Society*), so the
      "declined → choose another NGO" flow can be tried.
    - It also adds five demo donations for the demo donor Kavya (draft, requested, accepted,
      declined, cancelled), written exactly as the state machine would.
    - They're only added if that donor has no donations yet.
18. **Notifications deep-link** to `/donor/donations/:id` or `/ngo/requests/:id`. In-app
    notifications fire on every transition. Browser/system notifications follow the Phase 2.1
    rules.
19. **A verified mobile number is still not required** to send or accept a donation (see Phase 2
    item 20). It moves to Phase 4, where it matters for arranging pickups.

---

## Assumptions (Phase 4)

1. **Migration numbering:** the brief's "0004" is `007_scheduling_and_notifications.sql`, because
   001–006 already exist.
2. **Columns that already existed:** `notifications.link` (since 004) and the
   `(user_id, read, created_at)` index (since 003). 007 adds `type`, `donation_id` and a partial
   index for the unread count.
3. **Extra columns** beyond the brief:
   - `slot_proposals`: `kind` (initial / reschedule), `reason` and `decline_reason`.
   - `donations`: `missed_alert_sent_at` and `rate_nudge_sent_at`, so the missed-pickup and
     rating jobs are idempotent like the reminder.
4. **"Either party can cancel" a scheduled pickup** is split by role, as the brief describes:
   - The donor cancels → `CANCELLED` (reason required).
   - The NGO cancels → `REJECTED` (reason required), so the donor can choose another NGO.
   - The same NGO back-out is also allowed from `ACCEPTED`.
5. **Agreeing on a time is the transition, proposing is not.** Proposing, superseding and declining
   slots doesn't change the status, so it isn't in `status_history`; the `slot_proposals` table
   keeps it.
   - Accepting the first proposal is `ACCEPTED → SCHEDULED`.
   - An accepted reschedule keeps `SCHEDULED` and shows in the timeline as "Pickup moved to …".
6. **The reschedule cap counts accepted reschedules** (`reschedule_count`, at most 3). A declined
   request doesn't use one up; a 4th proposal is refused with `RESCHEDULE_LIMIT`.
7. **Slot rules are read literally:** the start is between 08:00 and 20:00 IST, and the window ends
   the same IST day (so 20:00–24:00 is refused). The UI offers 2-hour windows from 8 am to 8 pm;
   the API also accepts any 1–4 hour window that fits the rules.
8. **Collecting before the slot starts is allowed** (the NGO and donor may agree to come earlier).
   Accepting a proposal whose time has already passed is refused (`SLOT_IN_PAST`).
9. **Address and phone visibility:**
   - The accepting NGO sees them while the donation is `ACCEPTED`, `SCHEDULED` or `COLLECTED`.
   - They're hidden again once it's distributed, cancelled or returned. Other NGOs never see them.
   - The pickups list shows them only for upcoming pickups.
10. **NGO history** lists every request the NGO received. For donations that moved on to another
    NGO, the status shown is how *its own* request ended (`REJECTED` / `EXPIRED` / `CANCELLED`); it
    never learns where the donation went.
11. **History date filters** (`from` / `to`) use the creation date, as India-time calendar days.
    Search covers the organization or donor name, the city, item categories and item notes.
12. **CSV exports** use UTF-8 with a BOM (so Excel opens it correctly), CRLF line endings and
    India-time timestamps. Formula cells are neutralised (see Phase 5, item 9).
13. **"Add to calendar"** builds an `.ics` file in the browser (UTC times, 1-hour reminder). No
    calendar service is used.
14. **Notification polling:**
    - Polling is cheap: `/notifications/unread-count` every 30 seconds while the tab is visible. The
      list is fetched only when the count changes.
    - A background tab keeps polling only if browser notifications are allowed (from Phase 2.1),
      because that's how they get delivered.
15. **The email channel** is a stub behind `EMAIL_NOTIFICATIONS=true`. It only logs and never sends.
    A real provider can be added in `notifications/notifier.ts` without touching business code.
16. **The cron now runs hourly** (`0 * * * *`), as the brief asks. Request expiry also runs lazily
    on reads, so nothing waits up to an hour from a user's point of view.

## Assumptions (Phase 5)

1. **Migration numbering:** the brief's "0005" is `008_admin_complaints_categories.sql`.
   - `complaints` (since 003) gets the missing columns, plus `donation_outcome` and `updated_at`.
   - `categories` gets `sort_order` (seeded alphabetically) and `description`.
   - New: `admin_actions`, plus `donations.flagged_at` / `flag_reason` and `demo_dataset` flags
     on `users` and `donations`.
2. **Which donations can be disputed:** only "in progress" donations (`REQUESTED`, `ACCEPTED`,
   `SCHEDULED`, `COLLECTED`) move to `DISPUTED`.
   - Complaints on finished or closed donations (`DISTRIBUTED`, `CANCELLED`, `REJECTED`,
     `EXPIRED`) are still accepted and reviewed, but don't change the status.
   - Drafts can't be reported (`NOT_SENT`).
3. **One dispute per donation:**
   - If the other party reports too, their complaint copies the stored previous status.
   - When an admin closes either complaint, every open complaint on that donation closes with it,
     and the donation's outcome is applied once.
4. **Notes and outcomes:**
   - `start_review` needs no note.
   - `resolve` and `dismiss` need a resolution note (5+ characters), which both parties see.
   - `resolve` needs an outcome; `dismiss` defaults to `restore`.
   - Restoring a `REQUESTED` donation gives the NGO at least 2 more days to answer.
5. **"Part of the donation"** means the donor, or the NGO it is currently with. An NGO that earlier
   declined it can't report on it (404, like any other donation that isn't theirs).
6. **Suspension:**
   - The organization is hidden from the directory and suggestions, and can't receive new requests
     or move donations forward (`ORG_NOT_ACTIVE`). It can still back out of a pickup.
   - Its active donations are flagged and listed first in the donations monitor (with a "Flagged
     for review only" filter).
   - Unsuspending clears those flags; an admin can also clear one flag by hand.
   - The NGO and the affected donors are notified.
7. **Categories:**
   - Deactivating a group also deactivates its subcategories, and a subcategory can't be
     re-activated under an inactive group.
   - Inactive categories disappear from the public tree, the donate wizard and NGO onboarding;
     existing donations and NGO profiles keep them.
   - Unused categories can be deleted; used ones only deactivated. Names stay unique within a group.
8. **KPI details:**
   - The period is India-time calendar days; the default is the last 12 weeks.
   - The trend compares with the equally long period just before.
   - The city filter is the pickup city (the NGO counts use home or service city, the donor count
     uses any saved address).
   - "Registered donors / NGOs" are totals at the time of the request, not limited to the period.
   - Collection time is measured from the *first* request, so time lost to a declined NGO counts.
9. **CSV formula injection:** text cells starting with `=`, `+`, `-`, `@`, tab or carriage return get
   a leading `'`. Numbers are written as numbers, so negative numbers stay numeric.
10. **Report streaming:** each report stream opens its own database connection and closes it when the
    stream ends or the client disconnects (the request's own connection closes as soon as the
    handler returns).
11. *(Phase 6: the KPI queries were also rewritten; see PERFORMANCE.md.)* **KPI caching** uses the Workers Cache API with the full URL as the key, behind the admin check.
    Clients always get `private, no-store`. On a `*.workers.dev` subdomain the Cache API is a no-op,
    so caching takes effect on a custom domain; the queries are fast either way (well under 100 ms on
    the demo dataset).
12. **Charts are hand-built** SVG/CSS, not a library. Each has a caption, tooltips and a "Show the
    data" table (the text alternative). All admin pages are lazy-loaded, so donors and NGOs never
    download them.
13. **The demo dataset:**
    - It writes ordinary rows: 15 organizations, 140 donors and 300 donations, with deterministic
      randomness (seed 42).
    - It's flagged so `npm run db:demo -- wipe` removes it again. The wipe refuses to run if a *real*
      donation was sent to a demo organization.
    - Its accounts use `@demo-dataset.example` addresses and a random password, so nobody can log
      in as them.
    - Its job bookkeeping columns are pre-filled, so the hourly jobs don't send old reminders.
14. **The audit log** (`admin_actions`) records verification decisions too, which predate Phase 5.

---

## Decisions (Phase 6)

1. **Migration numbering:** Phase 6 adds `009_security_hardening.sql` and `010_performance_indexes.sql`.
2. **Session model:** 15-minute access tokens in memory, rotating refresh tokens in `sessionStorage`
   with reuse detection and a 30-second grace window. Cookies were rejected because the site and the
   API are different sites on `workers.dev` (third-party cookie). SECURITY.md has the reasoning.
3. **PBKDF2 = 20,000 iterations,** measured at about 7 ms in local workerd, to stay inside the Workers
   Free 10 ms CPU limit. Below OWASP guidance; documented as a free-tier trade-off.
4. **Encryption at rest** covers phone numbers, street address, landmark and coordinates (AES-256-GCM,
   key from a Worker secret). Email (login lookup), names, city and PIN code stay plaintext.
5. **Login lockout** is per email (HMAC-keyed), 5 failures → 15 minutes, identical for unknown emails.
6. **Registration still says "email already exists"** (409): accepted, rate-limited enumeration risk.
7. **Donor account deletion anonymizes** the account and keeps finished donations for impact figures;
   it is refused while a donation is in progress. NGO and admin deletion are not offered in the app.
8. **Demo accounts** (`users.demo_account`) cannot change their password or be deleted. A separate
   `DEMO_ADMIN_PASSWORD` creates a demo admin only when set.
9. **Production and demo seeds are separate** (`db:seed` = first admin + categories only;
   `db:seed:demo` = demo accounts and data). Scripts ignore `backend/.env` when `DATABASE_URL` is set in
   the shell, so local passwords can never reach production by accident.
10. **Website hosting:** Workers Static Assets (assets-only Worker) instead of Cloudflare Pages, following
    Cloudflare's current recommendation for single-page apps.
11. **Migrations are not run by CI;** they are a manual runbook step (DEPLOYMENT.md step 5).
12. **Lint uses oxlint** because `typescript-eslint` does not support TypeScript 7.
13. **The `ws` npm audit advisory** (dev-only, via wrangler/miniflare) is accepted and documented.
14. **Quantity input is a drum picker** (requested during Phase 6 review) with tap-to-type and full
    keyboard support, instead of the −/+ stepper.
15. **"Pandit onboarding module"** in the original brief is read as the onboarding of organizations
    and individual beneficiaries who receive donations (PRD.md explains the mapping).

## Decisions (UI refresh, 5 December 2026)

1. **Base font size 16px** (was 18px). On laptops the larger base made every page look
   oversized; 16px is the browser default and still passes the contrast and touch-target checks.
2. **Theme: "warm, but modern"** (chosen by the project owner from four options): the cream,
   forest-green and terracotta palette stays, surfaces are lighter and cards are white, and
   headings use Inter instead of the Fraunces serif. The largest headings are one size smaller.
3. **All animation uses GSAP** (requested by the project owner), through `frontend/src/lib/motion.tsx`.
   Only GSAP core and `@gsap/react` are used; the scroll-in trigger is a small local helper
   instead of the ScrollTrigger plugin, to keep about 18 KB gzip off the first page. Reduced
   motion turns every animation off. *(Superseded the same day by "Ocean blue" below.)*

## Decisions ("Ocean blue" refresh, 5 December 2026)

1. **Theme "Ocean blue"** (picked by the project owner after the first refresh looked too similar
   to the old one). Palette tokens renamed to brand / aqua / mist so the names match the colours.
2. **Minimal, box-free pages** (owner's request): no card borders or fills, callouts as a left
   line, filled inputs, white page. See DESIGN.md "Current look".
3. **No sidebar:** signed-in navigation moved into the top bar. (Built when "remove sidebar" was
   first read as the dashboard menu; kept because the full-width pages suit the minimal look.)
4. **Scrollbars hidden site-wide** (owner's request, "remove like this sidebars"); scrolling
   itself is unchanged, and keyboard users still have Page Up/Down and Space.
5. **Bolder GSAP motion with ScrollTrigger and SplitText.** The subtle first version was not
   noticeable, so scroll-linked effects and split-text headlines are back; together with the
   interactive scene this costs about 23 KB gzip more (main bundle 139 → 162.5 KB). Landing
   Lighthouse performance 96, the others 100; accessibility 100 on all three.
6. **README not updated** for these changes, at the owner's request, while the frontend is still
   being reworked.
