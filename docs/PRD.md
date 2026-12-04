# Product requirements: Donate & Reuse

Donation & Reuse Platform for Clothes and Household Items. *Donate & Reuse* is
the working title.

- [Problem](#problem)
- [Goals and non-goals](#goals-and-non-goals)
- [Users](#users)
- [Scope by phase](#scope-by-phase)
- [Functional requirements](#functional-requirements)
- [Non-functional requirements](#non-functional-requirements)
- [Success metrics (KPIs)](#success-metrics-kpis)
- [Requirements traceability](#requirements-traceability)
- [Out of scope](#out-of-scope)
- [Open questions and future work](#open-questions-and-future-work)

## Problem

Households in Indian cities have clothes and household items they no longer
use but that are still good. Giving them away is harder than it should be:
people do not know which organizations accept what, whether an organization is
genuine, or how to arrange collection. Organizations (NGOs, orphanages, and
individuals in need) in turn receive unsuitable items or cannot plan
pickups. Usable items end up stored indefinitely or thrown away.

## Goals and non-goals

**Goals**

1. A donor can list items and get them collected from their door by a
   **verified** organization in a few minutes of effort.
2. Organizations receive only requests that match what they accept and where
   they work, and can plan pickups.
3. Admins can verify organizations, keep the process trustworthy, resolve
   disputes and see the platform's impact.
4. Personal data (addresses, phone numbers) is shared only when needed and
   only with the organization doing the pickup.
5. Runs on free hosting tiers.

**Non-goals** (explicitly excluded): payments, fundraising, resale or
marketplaces, email sending, photo or document uploads.

## Users

| Role | Who | Needs |
| --- | --- | --- |
| **Donor** | A household member, often on a phone, sometimes older or less technical | list items quickly, choose a trustworthy organization, agree a pickup time, know what happened to the items |
| **NGO / beneficiary** (`ngo` role) | An NGO, an orphanage, or an **individual beneficiary** in need | get verified, receive suitable requests, accept or decline, schedule and record pickups and distribution |
| **Admin** | Platform operator | verify organizations, monitor donations, handle complaints, manage categories, report impact |

**Note on the "Pandit onboarding module".** The original brief lists a
"Pandit onboarding module". In this product there is no separate "pandit"
role; the module is interpreted as the **onboarding of the recipients of
donations**: NGOs, orphanages and individual beneficiaries. It is implemented
as the NGO onboarding wizard (profile, NGO Darpan ID, categories accepted,
service cities, address, contact) followed by admin verification. If a
different meaning was intended (for example, onboarding religious or community
institutions as a separate role), it would reuse the same wizard with a new
organization type.

## Scope by phase

| Phase | Delivered |
| --- | --- |
| 1 | Monorepo, full database schema, authentication, profile APIs, role-based dashboards |
| 2 | Design system and redesigned UI; donor profile and address book; NGO onboarding wizard; admin verification with audit trail; in-app notifications; public directory; phone OTP verification, location-assisted addresses, browser notifications |
| 3 | Donations: 4-step donate wizard with drafts, ranked NGO suggestions, requests, NGO inbox, one state machine for all status changes, automatic expiry |
| 4 | Pickup scheduling and rescheduling, collection and distribution, ratings, notification module with hourly jobs, history pages with CSV export |
| 5 | Admin tools: KPI dashboard and reports, donations monitor, complaints and disputes, organization suspension, category management, audit log, demo dataset |
| 6 | Security, performance, deployment and documentation pass (this release); donor data export and account deletion; quantity drum picker |

## Functional requirements

### Accounts
- **FR-1** Donors and NGOs register with name, email, Indian mobile number and password; admins are created only by the seed.
- **FR-2** Users sign in and out; sessions renew silently and end on password change.
- **FR-3** Users can change their name, phone and password; the mobile number can be verified by a one-time code.
- **FR-4** Donors can download their data and delete their account.

### Organizations (recipient onboarding)
- **FR-5** An NGO completes an onboarding wizard: type (NGO, orphanage, individual), name, NGO Darpan ID (required for NGOs and orphanages), description, contact, address, service cities, categories accepted.
- **FR-6** New organizations are pending until an admin approves; admins can reject or revoke with a reason; resubmission reopens review.
- **FR-7** A public directory lists verified, active organizations with search and filters, without private fields.

### Donations
- **FR-8** A donor lists items (category, quantity, condition, notes) in a wizard that saves a draft, chooses a pickup address and sends the donation to one verified organization chosen from ranked suggestions.
- **FR-9** The organization accepts or declines (with a reason); unanswered requests expire after 5 days; the donor can then choose another organization.
- **FR-10** Either side proposes a pickup slot (08:00–20:00 IST, 1–4 hours, up to 14 days ahead); the other accepts or declines; up to 3 reschedules.
- **FR-11** The organization marks the donation collected, then distributed (with people helped); the donor rates it.
- **FR-12** Either side can cancel or back out with a reason, according to the state machine.
- **FR-13** The donor's street address and phone are shown only to the organization that accepted, only while the pickup is ahead.
- **FR-14** Donors and organizations have a history page with filters and CSV export.

### Notifications
- **FR-15** Every status change notifies the other party in the app; reminders 24 hours before a pickup, missed-pickup alerts and rating nudges run hourly.

### Admin
- **FR-16** Admins see a KPI dashboard (period, trend vs previous period, city filter), time series and breakdowns, and download CSV reports.
- **FR-17** Admins monitor all donations, see full details for support, and clear flags.
- **FR-18** Donors and organizations can complain about a donation; an in-progress donation becomes DISPUTED until an admin resolves (restore or cancel) or dismisses.
- **FR-19** Admins can suspend and unsuspend organizations (with reason, notifications, flagged donations).
- **FR-20** Admins manage categories (add, rename, reorder, activate/deactivate, delete if unused).
- **FR-21** Every admin write is recorded in an audit log.

## Non-functional requirements

- **NFR-1 Security:** role-based access on every route; no IDOR; strong secrets enforced; short sessions with revocation; login lockout; strict security headers and CSP; HTTPS only; CORS locked to the site.
- **NFR-2 Privacy:** phone numbers and street addresses encrypted at rest; personal data never logged; data minimization; donor export and deletion.
- **NFR-3 Performance:** pages usable in under 3 seconds on a mid-range phone; Lighthouse mobile ≥ 90 for performance, accessibility and best practices on key pages.
- **NFR-4 Accessibility:** WCAG 2.1 AA colour contrast, keyboard operable, screen-reader labels, 44 px touch targets, reduced motion.
- **NFR-5 Cost:** free tiers of Cloudflare Workers, Hyperdrive and Neon.
- **NFR-6 Reliability:** idempotent jobs, transactional state changes with row locks, graceful handling of database cold starts.
- **NFR-7 Maintainability:** TypeScript strict, linted, tested against a real database in CI, generated API docs.

## Success metrics (KPIs)

Implemented on the admin dashboard (`GET /admin/kpis`), period = India-time
calendar days:

| KPI | Definition |
| --- | --- |
| Donations created / collected / distributed | count of donations sent to an organization, by the date of each event |
| Items created / collected / distributed | sum of item quantities, same dates |
| Repeat donation rate | donors with ≥ 2 donations ÷ donors with ≥ 1, in the period |
| Satisfaction | average rating (1–5) and distribution |
| Collection time | hours from the first request to collection (mean, median) |
| NGO response time | hours from request to accept/decline (mean, median) |
| Acceptance rate | accepted ÷ (accepted + declined) |
| New donors | donor accounts created in the period |
| Funnel | requested → accepted → scheduled → collected → distributed, with drop-off |

Targets are for the operator to set; the platform reports the numbers.

## Requirements traceability

| Req. | Implemented in | Verified by |
| --- | --- | --- |
| FR-1 | `routes/auth.ts`, `services/auth.service.ts`, `schemas/auth.ts`; `pages/public/Register.tsx` | `security.test.ts` (sessions); E2E run (RELEASE_REPORT.md) |
| FR-2 | `services/token.service.ts`, `middleware/auth.ts`, `frontend/src/lib/api.ts`, `auth/AuthContext.tsx` | `security.test.ts` › sessions (rotation, reuse, logout, password change) |
| FR-3 | `routes/users.ts`, `services/phone.service.ts`, `components/PasswordChangeCard.tsx` | `security.test.ts` (password change, phone re-verification) |
| FR-4 | `services/account.service.ts`, `components/DonorDataCard.tsx` | `security.test.ts` › donor data rights |
| FR-5 | `routes/organizations.ts`, `services/organizations.service.ts`, `pages/ngo/Onboarding.tsx` | `authz.test.ts`; E2E run |
| FR-6 | `services/verification.service.ts`, `pages/admin/VerificationQueue.tsx` | `authz.test.ts`; E2E run |
| FR-7 | `db/organizations.repo.ts` (`PUBLIC_COLUMNS`), `pages/public/Directory.tsx` | `security.test.ts` › privacy (public directory) |
| FR-8 | `services/donations.service.ts`, `pages/donor/donate/*` | `donationStateMachine.test.ts` › allowed transitions, request validation |
| FR-9 | `services/donationStateMachine.ts`, `services/ngoRequests.service.ts`, `services/jobs.service.ts` | `donationStateMachine.test.ts` › expiry, re-request, races |
| FR-10 | `services/slots.service.ts`, `lib/slotRules.ts`, `components/donations/SchedulePanel.tsx` | `scheduling.test.ts` › slot rules, scheduling transitions, rescheduling, races |
| FR-11 | `services/ngoRequests.service.ts`, `services/donations.service.ts` (rate) | `scheduling.test.ts` › transitions, ratings |
| FR-12 | `donationStateMachine.ts` (`TRANSITIONS`) | `donationStateMachine.test.ts` › forbidden transitions (every pair), wrong-role attempts |
| FR-13 | `db/donations.repo.ts` `requestForOrg`, `db/pickups.repo.ts` | `scheduling.test.ts` › privacy of the pickup address; `security.test.ts` › privacy |
| FR-14 | `db/pickups.repo.ts` `history`, `services/reports.service.ts`, `pages/shared/HistoryPage.tsx` | `scheduling.test.ts` › history, CSV; `admin.test.ts` › CSV safety |
| FR-15 | `notifications/notifier.ts`, `notifications/templates.ts`, `scheduled.ts`, `jobs.service.ts` | `scheduling.test.ts` › scheduled jobs are idempotent; state machine tests check notifications |
| FR-16 | `services/kpi.service.ts`, `services/reports.service.ts`, `pages/admin/Dashboard.tsx` | `admin.test.ts` › KPI formulas, dashboard performance |
| FR-17 | `services/adminMonitor.service.ts`, `pages/admin/Donations.tsx` | `authz.test.ts`; E2E run |
| FR-18 | `services/complaints.service.ts`, `pages/admin/Complaints.tsx` | `admin.test.ts` › complaint lifecycle |
| FR-19 | `adminMonitor.service.ts` `setSuspended` | `admin.test.ts` › suspension |
| FR-20 | `services/categories.service.ts`, `pages/admin/Categories.tsx` | `admin.test.ts` › category rules |
| FR-21 | `lib/audit.ts`, `admin_actions` table | `admin.test.ts` (audit rows written by admin actions) |
| NFR-1 | `middleware/*`, `config.ts`, `routes/catalog.ts`, `frontend/vite.config.ts` | `authz.test.ts` (every route); `security.test.ts`; SECURITY.md |
| NFR-2 | `lib/fieldCrypto.ts`, `lib/log.ts`, `account.service.ts` | `security.test.ts` › encryption at rest, donor data rights |
| NFR-3 | migration 010, `kpi.service.ts`, route-level code splitting | PERFORMANCE.md (EXPLAIN, Lighthouse, load test) |
| NFR-4 | `components/ui/*` | Lighthouse accessibility 100 (PERFORMANCE.md); oxlint jsx-a11y |
| NFR-5 | `wrangler.jsonc` files | DEPLOYMENT.md (free-tier limits) |
| NFR-6 | `donationStateMachine.ts` (row locks), `jobs.service.ts`, `db/client.ts` (connect retry) | race tests; idempotent job tests; 503 test in `security.test.ts` |
| NFR-7 | `.github/workflows/ci.yml`, `scripts/oxlint.json`, `scripts/gen-api-docs.ts` | CI workflow; TESTING.md |

## Out of scope

Payments, fundraising and resale; sending email (a stub exists behind a
flag); photo and document uploads (organizations give a document **link**);
real-time push when the browser is closed (Web Push); native mobile apps;
multi-language UI; NGO/admin self-service account deletion; admin two-factor
authentication.

## Open questions and future work

- Real email and SMS delivery through the existing notifier (paid providers, DLT registration in India).
- Web Push notifications when the browser is closed.
- Private document uploads for verification (R2 with signed URLs) instead of a link.
- Hindi and regional-language translations.
- Admin two-factor authentication; password reset by email.
- A custom domain to allow an `HttpOnly` refresh cookie and the KPI edge cache.
