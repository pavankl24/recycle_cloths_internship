# Video script: project demo (6–8 minutes)

A recorded walkthrough of Donate & Reuse for reviewers. Speak in your own
words; the lines below are a guide, not a text to read. The live-demo
version is [DEMO_SCRIPT.md](DEMO_SCRIPT.md).

## Recording checklist

- [ ] Use the deployed app if it is live (otherwise local, and say so).
- [ ] Demo data present: `db:seed:demo` (+ `db:demo` for a full dashboard).
- [ ] Open `/health` about a minute before recording so the database is awake.
- [ ] Sign in to three windows beforehand: donor
      (`demo.donor.kavya@example.com`), NGO (`demo.neemtree@example.org`),
      admin (`demo.admin@example.org`). **Never type or show a password on
      camera.**
- [ ] Browser at 110–125% zoom, bookmarks bar and other tabs hidden,
      notifications on your computer turned off.
- [ ] Screen recorder at 1080p; microphone tested; quiet room.
- [ ] Have a phone (or developer-tools mobile view) ready for one shot.
- [ ] Close the terminal or anything showing `.env` files or tokens.

## Shot list

| # | Time | Shot | What to show | What to say (guide) |
| ---: | --- | --- | --- | --- |
| 1 | 0:00–0:30 | Title card or landing page | project name, your name | "Donate & Reuse: a platform that gets unused clothes and household items to verified NGOs, orphanages and families in need, with doorstep pickup." |
| 2 | 0:30–1:00 | Landing page, scroll | how it works, trust section | The problem (items unused, trust, logistics) and the three roles. No payments, no resale. |
| 3 | 1:00–1:30 | Find NGOs | filters by city and category | Only verified organizations appear; private details are never public. |
| 4 | 1:30–3:00 | Donor: Donate items | quantity drum, address, ranked suggestions, send | Drafts are saved; suggestions match city and categories; the NGO has 5 days to answer. |
| 5 | 3:00–4:00 | NGO: Donation requests → request | before/after accepting; propose a slot | Address and phone appear only after accepting: privacy by design. |
| 6 | 4:00–4:40 | Donor: donation page | accept slot, timeline | Reminders, rescheduling (max 3), cancellation rules. |
| 7 | 4:40–5:10 | NGO | collected → distributed, people helped | |
| 8 | 5:10–5:30 | Donor | rating, history, CSV | |
| 9 | 5:30–6:30 | Admin: dashboard, organizations, complaints | KPIs and trends, verification queue, a complaint | How the platform stays trustworthy; KPIs from live data. |
| 10 | 6:30–7:10 | Phone | same flow on a phone | Mobile-first: large text and touch targets, accessible (Lighthouse accessibility 100 on the measured pages). |
| 11 | 7:10–7:50 | Code/docs (optional) | repository README, `/docs`, CI | Tech stack (React, Hono on Cloudflare Workers, Neon PostgreSQL), security (encryption, every route tested), free-tier hosting. |
| 12 | 7:50–8:00 | Closing | repository and live links on screen | Thank you. |

## After recording

- [ ] Watch it once fully: no passwords, tokens, real phone numbers or
      personal emails visible.
- [ ] Trim dead time while pages load (or keep one cold start and explain it).
- [ ] Upload (YouTube unlisted or Google Drive) and set sharing to **anyone
      with the link**; paste the link into [SUBMISSION_LINKS.md](SUBMISSION_LINKS.md).
