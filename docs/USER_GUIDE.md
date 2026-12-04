# User guide

How to use Donate & Reuse as a **donor**, an **organization** (NGO,
orphanage or individual beneficiary) and an **admin**. Screenshots were taken
from the app with the fictional demo data; mobile versions of each are in
[screenshots/](screenshots/) (`mobile-*.png`).

- [Getting started](#getting-started)
- [Donors](#donors)
- [Organizations](#organizations)
- [Admins](#admins)
- [Your account and data](#your-account-and-data)
- [Troubleshooting](#troubleshooting)

## Getting started

![Landing page](screenshots/desktop-01-landing.png)

1. Open the website and choose **Donate items** (donor) or **Register your
   NGO** (organization).
2. Enter your name, email, a 10-digit Indian mobile number and a password (8+
   characters).
3. A short **welcome setup** follows: verify your mobile number with a 6-digit
   code, add a pickup address (you can fill it from your location), and allow
   notifications. Every step can be skipped and done later from your profile.

![Log in](screenshots/desktop-03-login.png)

**Signing in:** you stay signed in while the tab is open. Closing the tab
signs you out, which is safer on shared phones. After 5 wrong passwords,
sign-in pauses for 15 minutes.

Anyone can browse **Find NGOs** without an account:

![Directory of verified organizations](screenshots/desktop-02-directory.png)

## Donors

![Donor home](screenshots/desktop-04-donor-home.png)

### Donate items (4 steps)

1. **Add items.** For each kind of item choose a category, the quantity and
   the condition. **How many?** is a drum: flick or scroll it, tap a number
   above or below to roll to it, or tap the middle number to type a larger one
   (for example 120). Keyboard: arrow keys, Page Up/Down, Home/End.
   ![Add items with the quantity drum](screenshots/desktop-05-donate-items.png)
2. **Pickup address.** Choose a saved address or add one.
3. **Choose NGO.** Suggestions are verified organizations that serve your city
   and accept your items, closest match first.
4. **Review & send.** The organization has **5 days** to answer.

Your progress is saved as a draft; **Save & finish later** keeps it.

### After you send

- **Accepted:** the organization can now see your address and phone. Either of
  you proposes a pickup time (between 8 am and 8 pm, 1–4 hours long); the
  other accepts it. A pickup can be moved up to 3 times.
- **Declined or no answer in 5 days:** send it to a different organization.
- **Collected → Distributed:** the organization records it; you can then
  **rate** the experience (1–5 stars).
- **Cancel:** possible until the items are collected (a reason is needed once
  the organization has accepted).
- **Report a problem:** on any donation in progress; the donation is put on
  hold until the team reviews it.

![Donation detail with timeline](screenshots/desktop-06-donation-detail.png)

**History** lists everything you have given, with filters and a CSV download:

![Donor history](screenshots/desktop-07-donor-history.png)

## Organizations

1. Register, then complete the **organization profile**: type (NGO,
   orphanage, individual), name, **NGO Darpan ID** (required for NGOs and
   orphanages, for example `MH/2017/0123456`), a description, contact person
   and phone, address, the cities you serve and the item categories you
   accept.
2. Submit for verification. The platform team reviews it; you are notified of
   the decision. Until you are verified, donors cannot find you.

### Requests

![Request inbox](screenshots/desktop-08-ngo-inbox.png)

- **Donation requests** shows New, Accepted, Declined, Expired and Cancelled
  requests. Before you accept you see the donor's first name, the items and
  the area (city, PIN code).
- **Accept** (optionally with a note) or **Decline** (with a reason). After
  accepting you see the donor's full name, address and phone, until the
  donation is distributed or closed.
- Propose or accept a **pickup time**, then mark it **collected** and later
  **distributed** (with the number of people helped).

![Request detail](screenshots/desktop-09-ngo-request.png)

**Pickups** lists upcoming and overdue pickups:

![Pickups](screenshots/desktop-10-ngo-pickups.png)

## Admins

### Dashboard

KPIs for a period (default: last 12 weeks), compared with the previous
period, with an optional city filter: donations and items created, collected
and distributed, repeat donation rate, satisfaction, collection time, NGO
response time and acceptance rate, plus charts, the funnel, breakdowns by
category and city, the NGO leaderboard, **Print report** and CSV exports.
Each chart has a **Show the data** table.

![Admin dashboard](screenshots/desktop-11-admin-dashboard.png)

### Other admin pages

- **Organizations:** review pending profiles (approve, or reject with a
  reason), revoke a verification, suspend or unsuspend.
  ![Verification queue](screenshots/desktop-12-admin-verification.png)
- **Donations:** every donation with filters and search; flagged ones (from a
  suspended organization) first; full details for support.
  ![Donations monitor](screenshots/desktop-13-admin-donations.png)
- **Complaints:** start a review, then **resolve** (restore the donation or
  cancel it) or **dismiss**, with a note both parties see.
  ![Complaints](screenshots/desktop-14-admin-complaints.png)
- **Categories:** add, rename, reorder, activate or deactivate; unused ones
  can be deleted.

Every admin change is recorded in an audit log.

## Your account and data

- **Profile / Account:** change your name and mobile number (a new number
  must be verified again) and your password. Changing your password signs you
  out on all other devices.
- **Download my data** (donors): a JSON file with everything we store about
  you.
- **Delete my account** (donors): enter your password and type `DELETE`.
  Your name, email, phone, saved addresses and notes are removed; finished
  donations stay as anonymous records. Not possible while a donation is in
  progress.
- **Demo accounts** cannot change their password or be deleted.

## Troubleshooting

| You see | What it means |
| --- | --- |
| "Waking up the server…" | the free database was asleep; wait a few seconds |
| "Too many failed attempts…" | sign-in is paused for that email for 15 minutes |
| "Your session has ended" | you changed your password elsewhere, or were signed out; sign in again |
| Pickup time refused | times must start between 8 am and 8 pm, last 1–4 hours, and be at least 2 hours ahead |
| Can't send to an organization again | each donation can be sent to an organization only once; choose another |
