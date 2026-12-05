<div class="title">

# Donate & Reuse

## A Donation and Reuse Platform for Clothes and Household Items

**Internship project report**

Submitted by: **[Your name]** · [Roll / registration number]

[Course and branch] · [Institution]

Internship at: [Organization] · [Start date] – [End date]

Guide / mentor: [Name, designation]

December 2026

</div>

<!-- pagebreak -->

## Declaration

[Write your declaration here in your own words, as your institution requires
(for example, that this report describes work you carried out during the
internship and has not been submitted elsewhere). Sign and date it.]

## Certificate

[Space for the certificate from the organization or your institution, if
required. Do not fill in on anyone's behalf.]

## Acknowledgements

[Your acknowledgements, in your own words.]

<!-- pagebreak -->

## Abstract

Usable clothes and household items often go unused because giving them away
is inconvenient and donors cannot easily tell which organizations are genuine
or what they accept. *Donate & Reuse* is a responsive web platform that
connects **donors** with **verified** NGOs, orphanages and individual
beneficiaries and arranges doorstep pickup, while **admins** verify
organizations, resolve disputes and monitor impact. It deliberately excludes
payments, fundraising and resale.

The system is a React single-page application and a TypeScript API (Hono) on
Cloudflare Workers with PostgreSQL (Neon) reached through Cloudflare
Hyperdrive, designed to run on free hosting tiers. Every change of a
donation's status goes through one state machine. The final phase hardened
security (short-lived sessions with revocation, encryption of phone numbers
and addresses at rest, strict security headers, an authorization test over
all 86 API routes), measured and improved performance (admin KPI queries 766
→ 193 ms on 20,000 donations; Lighthouse mobile accessibility 100), and
prepared deployment and documentation. 225 automated tests run against a
real PostgreSQL database, and a 15-step end-to-end run through the user
interface passed on a local production-like build. The application has not
yet been deployed to the internet at the time of writing.

<!-- pagebreak -->

## Contents

1. Introduction
2. Problem statement
3. Objectives and scope
4. Background and approach
5. Requirements
6. System architecture
7. Technology stack
8. Database design
9. Donation lifecycle
10. Implementation
11. User interface and accessibility
12. Security
13. Performance
14. Testing
15. Deployment
16. Results
17. Challenges and how they were solved
18. Limitations
19. Future enhancements
20. Conclusion

References

<!-- pagebreak -->

## 1. Introduction

Many households in Indian cities keep clothes their children have outgrown,
extra kitchenware, bedding or furniture that is still in good condition.
Organizations that could use these items (NGOs, children's homes, people
collecting for families in need) need predictable, suitable donations and a
way to arrange collection. This project builds a platform between the two,
with a third role, the admin, who keeps it trustworthy.

The project was built in six phases: foundations (schema, authentication),
profiles and organization onboarding, donations, scheduling and outcomes,
admin tools, and finally hardening, performance, deployment and
documentation. This report describes the resulting system.

## 2. Problem statement

- Donors do not know which organizations accept which items in their area,
  or whether an organization is genuine.
- Arranging a pickup takes calls and messages back and forth, and plans fall
  through without reminders.
- Organizations receive items they cannot use, or requests from areas they do
  not serve.
- Sharing a home address and phone number with an unknown party is a real
  privacy concern.
- There is little visibility of the outcome: what was collected, distributed
  and how many people it helped.

## 3. Objectives and scope

**Objectives**

1. Let a donor list items and get them collected from home by a verified
   organization with minimal effort, including on a phone.
2. Route requests only to organizations that serve the donor's city and
   accept those items.
3. Share the donor's address and phone only with the organization that
   accepted, and only while the pickup is ahead.
4. Give admins verification, dispute handling and impact reporting.
5. Run on free tiers of modern hosting.

**In scope:** three roles (donor, NGO/beneficiary, admin), registration and
sessions, organization onboarding and verification, donations with drafts,
suggestions, requests, scheduling, collection, distribution, ratings,
complaints, notifications, admin dashboard and reports, data export and
deletion for donors.

**Out of scope:** payments, fundraising, resale, sending email, photo or
document uploads, native mobile apps, multiple languages.

The brief's "Pandit onboarding module" is interpreted as the onboarding of
recipients of donations (NGOs, orphanages and individual beneficiaries),
implemented as the organization onboarding wizard plus admin verification
(see PRD.md).

## 4. Background and approach

Donations of goods are commonly arranged informally (through acquaintances,
messaging groups or by dropping items at a collection point). The design
choices of this platform respond to the weaknesses of informal arrangements
listed in section 2:

- **Verification before visibility:** organizations appear to donors only
  after an admin approves them, using the NGO Darpan ID issued under NITI
  Aayog's NGO Darpan portal for NGOs and orphanages.
- **Matching instead of broadcasting:** a donation is sent to one
  organization at a time, chosen from suggestions ranked by city and
  accepted categories; if it is declined or not answered in 5 days, the donor
  chooses another.
- **Progressive disclosure of personal data:** the area (city, PIN code) is
  enough to decide; the full address and phone follow acceptance.
- **One source of truth for status:** a state machine with a full timeline,
  so every party sees the same history.

## 5. Requirements

Functional requirements (21) and non-functional requirements (7) are listed
with their implementation and verification in PRD.md (requirements
traceability table). In summary:

| Area | Key requirements |
| --- | --- |
| Accounts | register donor/NGO; sessions; profile and mobile verification; donor export and deletion |
| Organizations | onboarding wizard with NGO Darpan ID, categories, service cities; admin verification; public directory |
| Donations | items wizard with drafts; suggestions; request; accept/decline; expiry; pickup slots with up to 3 reschedules; collected; distributed; rating; cancellation rules |
| Notifications | in-app on every status change; hourly reminders and alerts |
| Admin | KPI dashboard and reports; donations monitor; complaints and disputes; suspension; categories; audit log |
| Non-functional | security, privacy, < 3 s pages on phones, WCAG AA, free tiers, reliability, maintainability |

<!-- pagebreak -->

## 6. System architecture

![Figure 1: Architecture](report-assets/01-architecture.png)

The website is a set of static files served by an assets-only Cloudflare
Worker; the API is a second Worker. Each API request opens a PostgreSQL
client through Hyperdrive, which keeps a connection pool next to the Neon
database. An hourly Cron Trigger runs reminders, missed-pickup alerts,
request expiry and rating nudges.

![Figure 2: Life of an API request](report-assets/04-request-lifecycle.png)

Every request passes through the same middleware chain: configuration
validation, security headers, HTTPS check, CORS, a 32 KB body limit, then
per-route authentication, role checks, rate limits and zod validation before
the business logic.

## 7. Technology stack

| Layer | Choice | Reason |
| --- | --- | --- |
| Frontend | React 19, React Router 8, Vite 8, Tailwind CSS 4 | component model, route-level code splitting, design tokens |
| API | Hono 4 on Cloudflare Workers | small, built for Workers |
| Validation | zod 4 | one schema per request; also generates the OpenAPI document |
| Database | PostgreSQL (Neon) via Hyperdrive and `pg` | relational constraints, row locks, partial unique indexes |
| Language | TypeScript (strict) | one language across API, UI, scripts and tests |
| Tests and tools | Vitest, Playwright, Lighthouse, autocannon, oxlint | real-database tests, browser automation, measurements |
| Hosting | Cloudflare Workers + Workers Static Assets, Neon | free tiers |

## 8. Database design

![Figure 3: Main entities and relationships](report-assets/02-data-model.png)

The schema has 19 tables created by 10 migrations. Integrity is enforced in
the database where possible: a partial unique index allows only one active
request per donation, one pending slot proposal, one rating per donation and
one default address per user; a trigger rejects items in inactive
categories; length checks bound every free-text field. Phone numbers, street
addresses, landmarks and coordinates are stored encrypted (section 12); city
and PIN code stay in plain text for matching and statistics.

## 9. Donation lifecycle

![Figure 4: Donation state machine](report-assets/03-state-machine.png)

A single module changes `donations.status`. Each transition locks the
donation row, checks that the move is allowed and that the actor has the
right role and relationship, applies side effects, writes a `status_history`
entry and queues notifications, all in one transaction. Illegal moves return
409, a legal move by the wrong party 403, and someone else's donation 404.
Proposing and declining pickup slots does not change the status; agreeing on
a slot moves `ACCEPTED → SCHEDULED`. A complaint on a donation in progress
puts it into `DISPUTED` until an admin restores it or cancels it.

## 10. Implementation

| Module | What it does | Main files |
| --- | --- | --- |
| Authentication | registration, login with lockout, refresh rotation, logout, password change | `services/auth.service.ts`, `services/token.service.ts`, `middleware/auth.ts` |
| Organizations | onboarding wizard, verification, public directory | `services/organizations.service.ts`, `services/verification.service.ts`, `pages/ngo/Onboarding.tsx` |
| Donations | drafts, suggestions, requests, NGO inbox | `services/donations.service.ts`, `services/ngoRequests.service.ts` |
| Scheduling | slot proposals, reschedules, rules (08:00–20:00 IST, 1–4 h, 2 h–14 days ahead) | `services/slots.service.ts`, `lib/slotRules.ts` |
| Notifications | in-app messages per event, email stub, hourly jobs | `notifications/`, `services/jobs.service.ts` |
| Admin | KPIs, reports (streamed CSV), monitor, complaints, suspension, categories, audit log | `services/kpi.service.ts`, `services/reports.service.ts`, `services/complaints.service.ts` |
| Data rights | donor export and account deletion | `services/account.service.ts` |

The full endpoint reference is generated from the code (API.md and
openapi.json); a route catalog declares the access policy of each of the 86
routes and is checked by the tests.

## 11. User interface and accessibility

The interface is mobile-first: an 18 px base font, 44 px minimum touch
targets, a bottom tab bar on phones and a sidebar on larger screens. Native
elements are used where possible (dialog, button, fieldset), with ARIA only
where needed. During the final phase the quantity field became a drum
("cylinder") picker on request: it scrolls like a phone's time picker, the
middle number can be tapped to type, and it is exposed as an ARIA spinbutton
with full keyboard support. Lighthouse measured accessibility at 100 on the
landing page, the login page and the signed-in donor dashboard.

![Screenshot: donor home on a phone](screenshots/mobile-04-donor-home.png)

## 12. Security

![Figure 5: Session handling](report-assets/05-session-flow.png)

| Measure | Implementation |
| --- | --- |
| Sessions | 15-minute HS256 access tokens kept in memory; 256-bit refresh tokens (only SHA-256 stored) rotated on every use with reuse detection; each request re-checks token version, status and role |
| Passwords | PBKDF2-SHA256, 20,000 iterations (measured about 7 ms in local workerd to fit the free plan's 10 ms CPU limit; below OWASP guidance, documented as a trade-off) |
| Login | same message for unknown email and wrong password; lockout after 5 failures for 15 minutes, keyed by an HMAC of the email |
| Authorization | role guards on every route; owner-scoped queries (someone else's resource is 404); an automated test calls all 86 routes without a token, with each wrong role and as another owner |
| Privacy | donor address and phone only to the accepting organization while the pickup is ahead; organization registration numbers and contacts never public |
| Encryption at rest | AES-256-GCM for phone numbers and street addresses, with a key-rotation procedure |
| Transport and headers | HTTPS only; HSTS; strict CSP without `unsafe-inline`; frame denial; no-referrer; exact-origin CORS |
| Logging | fixed, PII-free error format |
| Data rights | donor JSON export and account deletion with anonymization |
| Supply chain | exact dependency versions; secret scan of the repository and its history in CI |

## 13. Performance

All measurements are local (laptop, local PostgreSQL), not on the deployed
system.

| Measurement | Before | After |
| --- | --- | --- |
| Admin KPI cards, 20,000 donations | 766 ms | 193 ms |
| Admin KPI breakdowns | 507 ms | 151 ms |
| Admin donation monitor | 107 ms | 57 ms |
| Donor / NGO / public read paths | 0.4–12 ms | unchanged |
| Main JavaScript bundle (gzip) | 147 KB | 110 KB (139 KB after GSAP was added in the UI refresh) |
| Lighthouse mobile performance (landing / login / dashboard) | – | 98 / 97 / 98 (final build); 99 / 100 / 100 after the UI refresh |
| Load test, 10 connections (login / directory / create donation) | – | 35 / 111 / 62 requests per second, 0 errors |

The improvements came from two indexes on `status_history` and
`donation_items`, rewriting KPI queries to aggregate in one pass instead of
one subquery per donation, and route-level code splitting. The free database
sleeps after 5 idle minutes; the API retries the connection with backoff,
returns a retryable 503 if it cannot connect, and the website shows a "waking
up" notice for slow requests.

## 14. Testing

| Suite | Tests | Focus |
| --- | ---: | --- |
| Donation state machine | 106 | every allowed and forbidden transition, roles, ownership, races, expiry |
| Scheduling | 34 | slot rules, reschedules, ratings, idempotent jobs, history, address privacy |
| Admin | 21 | complaints and disputes, KPI formulas, categories, suspension, CSV safety |
| Authorization matrix | 37 | all 86 routes: 401 / 403 / IDOR |
| Security | 27 | sessions, lockout, encryption, privacy, headers, CORS, configuration, data rights |
| **Total** | **225** | all passing against a real PostgreSQL database |

A 15-step end-to-end run through the user interface (Playwright with Google
Chrome) covered registration of a donor and an NGO, onboarding, admin
approval, a donation through request, acceptance, scheduling, collection,
distribution, rating, a complaint and its resolution, the KPI dashboard and a
CSV download; the final state was also checked directly in the database.
Not covered: frontend unit tests, the deployed environment, physical phones,
live SMS.

## 15. Deployment

The deployment is fully scripted and documented (DEPLOYMENT.md): create a
Neon project, create a Hyperdrive configuration, run migrations and the
production seed, deploy the API Worker, set two secrets, build and deploy the
website, and point CORS at the website. A GitHub Actions workflow runs type
checks, lint, the secret scan, the tests on PostgreSQL 18 and the build on
every push, and deploys the main branch. The configuration was validated with
`wrangler deploy --dry-run`; the API bundle is 239 KB gzipped against a 3 MB
free-plan limit. The free-plan limits that matter most are 100,000 API
requests and 100,000 database queries per day and Neon's monthly compute
hours; the runbook explains what happens when each is reached.

## 16. Results

The platform implements all 21 functional requirements of the PRD. Selected
screens (all data fictional):

![Screenshot: landing page](screenshots/desktop-01-landing.png)

![Screenshot: donating items with the quantity drum](screenshots/desktop-05-donate-items.png)

![Screenshot: an organization's view of a request](screenshots/desktop-09-ngo-request.png)

![Screenshot: admin dashboard with key indicators](report-assets/dashboard-top.png)

## 17. Challenges and how they were solved

| Challenge | Solution |
| --- | --- |
| Password hashing within a 10 ms CPU budget per request | measured PBKDF2 cost in the Workers runtime and chose 20,000 iterations, with lockout and rate limits as compensating controls |
| Sessions across two different sites (no cookies) | in-memory access token, rotating refresh token in tab storage, reuse detection, single shared refresh in the browser |
| Revoking sessions immediately (password change, suspension) | token version checked on every request |
| Encrypting fields that the app compares (phone changes) | compare after decryption in the application; plaintext rows migrated by a re-runnable script |
| Slow KPI queries on realistic data volumes | measured with EXPLAIN ANALYZE on a 20,000-donation dataset, added two indexes and rewrote correlated subqueries |
| Database that sleeps when idle | connection retry with backoff, retryable 503, friendly UI notice, uptime checks that do not touch the database |
| Proving access control on every route | a route catalog checked against the registered routes, driving an automated 401/403/IDOR test |
| A rate limit that logged users out on shared networks | found while automating screenshots; refresh moved to a roomier limit with a regression test |

## 18. Limitations

- Not deployed at the time of writing; all performance figures are local.
- No email delivery or Web Push; SMS only through a paid provider (untested
  live).
- Password hashing strength is limited by the free plan's CPU budget.
- Rate limits are per server instance (best effort); the login lockout is
  global.
- No frontend unit tests; the end-to-end run is not part of CI.
- Free-tier quotas cap daily traffic.

## 19. Future enhancements

Real email and SMS notifications through the existing notification module;
Web Push; private document uploads for verification; Hindi and regional
languages; admin two-factor authentication and password reset; a custom
domain enabling an `HttpOnly` refresh cookie and edge caching of KPIs;
automated browser tests in CI.

## 20. Conclusion

Donate & Reuse delivers a complete donation workflow for three roles, from
listing items to recording how many people they helped, with privacy built
into what each party can see. The final phase made it ready for a public
deployment: sessions and data are protected, every route's access is tested,
the slowest queries were measured and fixed, and the deployment, operation
and use of the system are documented step by step.

## References

1. Cloudflare Workers documentation — limits, static assets, Cron Triggers, environments. https://developers.cloudflare.com/workers/
2. Cloudflare Hyperdrive documentation. https://developers.cloudflare.com/hyperdrive/
3. Neon documentation and plans. https://neon.com/docs
4. OWASP Password Storage Cheat Sheet. https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html
5. W3C, Web Content Accessibility Guidelines (WCAG) 2.1. https://www.w3.org/TR/WCAG21/
6. NGO Darpan, NITI Aayog. https://ngodarpan.gov.in/
7. Hono. https://hono.dev/ · React. https://react.dev/ · Vite. https://vite.dev/
8. Playwright. https://playwright.dev/ · Lighthouse. https://developer.chrome.com/docs/lighthouse/
9. Project documentation in this repository: PRD.md, TECHNICAL.md, API.md, SECURITY.md, PERFORMANCE.md, DEPLOYMENT.md, TESTING.md, RELEASE_REPORT.md.
