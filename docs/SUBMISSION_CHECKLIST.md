# Submission checklist

Work through this before submitting. Items marked **(done)** were completed
and verified in the repository on 4 December 2026; everything else needs you
(your accounts, your links, your voice).

## 1. Repository

- [x] **(done)** No secrets in the tree or the git history — `npm run check:secrets` (CI runs it too).
- [x] **(done)** `.env` files ignored; only `.env.example` files committed.
      Note: `.gitignore` itself is intentionally kept out of the repository
      (commit `400fb0d`); the ignore rules live in your local `.gitignore` /
      `.git/info/exclude`. If reviewers will clone and run the project, consider
      committing it so they get the same rules.
- [x] **(done)** No debug logging or dead code in `frontend/src` and `backend/src` (only documented operational logs).
- [x] **(done)** README with pitch, screenshots, features by role, architecture, quick start, demo accounts, docs, limitations, future work, CI badge.
- [x] **(done)** MIT `LICENSE`; `CHANGELOG.md`.
- [ ] Add your internship details under "About this project" in the README.
- [ ] Set the GitHub repository **description** and **topics** (suggestions are in the README).
- [ ] Push to GitHub and confirm the **CI** badge is green.

## 2. Deployed app

- [ ] Deploy following [DEPLOYMENT.md](DEPLOYMENT.md) steps 1–9.
- [ ] Demo accounts on the deployed database (step 11) with demo-only passwords.
- [ ] Optional demo dataset for a full dashboard (`npm run db:demo`).
- [ ] Warm up before sharing: `node scripts/warm-up.mjs <apiUrl> <siteUrl>`
      (or `curl.exe -s <apiUrl>/health`), about a minute before a review.
- [ ] Put the live URL in the README ("Live demo") and in [SUBMISSION_LINKS.md](SUBMISSION_LINKS.md).
- [ ] Uptime monitor on `<apiUrl>/health/live`.

### Smoke test — laptop

- [ ] Landing page loads over HTTPS; no errors in the browser console.
- [ ] Reload on `/organizations` works (no 404).
- [ ] Register a new donor; log out; log in.
- [ ] Donate flow to a verified NGO; NGO accepts; slot proposed and accepted.
- [ ] Admin: dashboard loads; CSV downloads.
- [ ] Response headers include `content-security-policy` and `strict-transport-security`.

### Smoke test — phone

- [ ] Landing page and bottom tabs fit the screen; text readable without zooming.
- [ ] Sign in as the demo donor; the quantity drum scrolls with a finger and the middle number opens the keypad.
- [ ] Address form and NGO list usable one-handed.
- [ ] Rotate the phone once: layout still works.

## 3. Report and videos

- [ ] Review [PROJECT_REPORT.md](PROJECT_REPORT.md): fill in the title-page placeholders (name, roll number, institution, guide), check the acknowledgements are yours.
- [ ] Regenerate the PDF after editing: `npm run report:pdf` → `docs/PROJECT_REPORT.pdf`.
- [ ] Record the project video ([VIDEO_PROJECT_SCRIPT.md](VIDEO_PROJECT_SCRIPT.md)).
- [ ] Fill in and record the internship video ([VIDEO_INTERNSHIP_SCRIPT.md](VIDEO_INTERNSHIP_SCRIPT.md)) — your own experience only.
- [ ] Upload the PDF and videos with sharing set to **anyone with the link**.

## 4. Links

- [ ] Fill in [SUBMISSION_LINKS.md](SUBMISSION_LINKS.md).
- [ ] `npm run check:links` passes (all five links open without signing in).
- [ ] Open every link once in a private/incognito window.

## 5. Final look

- [ ] [RELEASE_REPORT.md](RELEASE_REPORT.md) still matches what you deploy (re-run the checks in its section 1 if you change code).
- [ ] No real personal data in screenshots, videos or the demo database.
