# Demo script (7 minutes)

A live walkthrough of the full donation journey with the demo accounts.
Times are cumulative targets. For the recorded video version, see
[VIDEO_PROJECT_SCRIPT.md](VIDEO_PROJECT_SCRIPT.md).

## Before the demo (10 minutes, not on camera)

- [ ] Demo data loaded (`npm run db:seed:demo`; optionally `npm run db:demo`
      for a full dashboard). On the deployed app see DEPLOYMENT.md step 11.
- [ ] Wake the database: open `/health` once a minute before starting.
- [ ] Three browser windows, each signed in (closing a tab signs out):
      **Donor** `demo.donor.kavya@example.com`, **NGO**
      `demo.neemtree@example.org`, **Admin** `demo.admin@example.org`.
- [ ] One extra private window, signed out, on the landing page.
- [ ] Phone (or mobile view in developer tools) for one mobile moment.
- [ ] Zoom the browser to 110–125% so text is readable on screen.

## Script

| Time | Screen | Say / do |
| --- | --- | --- |
| 0:00–0:40 | Landing page (signed out) | The problem: good clothes and household items go unused because donating is a hassle and trust is low. Donate & Reuse connects donors with **verified** NGOs, orphanages and individuals, with free doorstep pickup. No payments, no resale. |
| 0:40–1:10 | Find NGOs | Public directory: only verified organizations, filter by city and category. Note that phone numbers and registration IDs are never public. |
| 1:10–2:40 | Donor window: Donate items | Add two items (show the **quantity drum**: flick, then tap the middle and type 12). Choose the saved address. Show the **ranked suggestions** (serve the city, accept these categories). Send to Neem Tree. Point at the 5-day answer window. |
| 2:40–3:40 | NGO window: Donation requests | The new request shows first name, items and area only. **Accept** with a note; the donor's address and phone now appear. Propose a pickup slot (tomorrow 10–12). |
| 3:40–4:20 | Donor window: the donation | Status **Accepted**, timeline, the NGO's note. Accept the proposed slot → **Scheduled**. Mention reminders 24 h before and the reschedule limit. |
| 4:20–5:00 | NGO window | Mark **Collected**, then **Distributed** with "people helped". |
| 5:00–5:30 | Donor window | Rate 5 stars. Show **History** with filters and **Download CSV**. |
| 5:30–6:30 | Admin window: Dashboard | KPIs vs the previous period, donations over time, funnel, categories, cities, NGO leaderboard, **Show the data** tables, **Print report**. Open **Organizations** (verification queue) and **Complaints** briefly: a complaint puts a donation on hold until resolved. |
| 6:30–7:00 | Phone / mobile view | Same app on a phone: bottom tabs, large touch targets. Close: security (encrypted addresses and phones, every route tested for access), runs on free Cloudflare + Neon tiers, documentation in `/docs`. |

## If something goes wrong

- **"Waking up the server…"**: say it out loud ("the free database sleeps
  after 5 idle minutes"), wait 2–3 seconds.
- **No suggestions in step 3:** the address city must be served by a
  verified NGO accepting those categories; use Bengaluru items like Clothes.
- **Signed out:** a tab was closed; sign in again (passwords are in your
  password manager, never on screen).
- **Slot refused:** choose a time at least 2 hours ahead, between 8 am and 8 pm.
