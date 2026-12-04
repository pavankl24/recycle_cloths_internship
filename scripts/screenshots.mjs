#!/usr/bin/env node
/**
 * Takes the documentation screenshots (desktop 1280×800 and mobile 390×844)
 * with Playwright, using the installed Google Chrome. Signs in as the demo
 * donor, demo NGO and demo admin (passwords from backend/.env:
 * DEMO_PASSWORD, DEMO_ADMIN_PASSWORD; never printed).
 *
 *   node scripts/screenshots.mjs [siteUrl] [apiUrl]
 *   defaults: http://localhost:8790  http://localhost:8787
 *
 * Needs the demo seed (npm run db:seed:demo) and, for a populated admin
 * dashboard, the demo dataset (npm run db:demo). Writes docs/screenshots/*.png.
 */
import { existsSync, mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const site = (process.argv[2] ?? 'http://localhost:8790').replace(/\/$/, '');
const api = (process.argv[3] ?? 'http://localhost:8787').replace(/\/$/, '');
if (existsSync('backend/.env')) process.loadEnvFile('backend/.env');
const OUT = 'docs/screenshots';
mkdirSync(OUT, { recursive: true });

const ACCOUNTS = {
  donor: { email: 'demo.donor.kavya@example.com', password: () => process.env.DEMO_PASSWORD },
  ngo: { email: 'demo.neemtree@example.org', password: () => process.env.DEMO_PASSWORD },
  admin: { email: 'demo.admin@example.org', password: () => process.env.DEMO_ADMIN_PASSWORD },
};

async function login(role) {
  const a = ACCOUNTS[role];
  const password = a.password();
  if (!password) throw new Error(`Password for the demo ${role} is not set in backend/.env.`);
  const res = await fetch(`${api}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: a.email, password }) });
  if (!res.ok) throw new Error(`Demo ${role} login failed (${res.status}).`);
  return res.json();
}

const apiGet = async (session, path) => {
  const res = await fetch(`${api}${path}`, { headers: { Authorization: `Bearer ${session.token}` } });
  if (!res.ok) throw new Error(`GET ${path} → ${res.status}`);
  return res.json();
};

/** One browser page per role and viewport; the session is put where the app keeps it. */
async function pageFor(browser, viewport, session) {
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: viewport.width < 500 ? 2 : 1,
    isMobile: viewport.width < 500,
    hasTouch: viewport.width < 500,
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  });
  const page = await context.newPage();
  if (session) {
    await page.goto(`${site}/login`);
    await page.evaluate((v) => sessionStorage.setItem('dr.refresh', v), JSON.stringify({ refreshToken: session.refreshToken, refreshExpiresAt: Date.parse(session.refreshExpiresAt) }));
  }
  return page;
}

async function shot(page, path, file, { full = false, waitFor } = {}) {
  for (let attempt = 1; ; attempt++) {
    try {
      await page.goto(`${site}${path}`, { waitUntil: 'networkidle' });
      break;
    } catch (err) {
      // Chrome occasionally reports ERR_NETWORK_CHANGED on Windows; try again.
      if (attempt >= 3) throw err;
      await page.waitForTimeout(1000);
    }
  }
  if (waitFor) await page.locator(waitFor).first().waitFor({ timeout: 15000 });
  await page.waitForTimeout(400); // let count-up numbers and fonts settle
  await page.screenshot({ path: `${OUT}/${file}.png`, fullPage: full });
  console.log(`  ${file}.png`);
}

const DESKTOP = { width: 1280, height: 800 };
const MOBILE = { width: 390, height: 844 };

const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  for (const [name, viewport] of [['desktop', DESKTOP], ['mobile', MOBILE]]) {
    // One login per role and viewport (each browser context needs its own session).
    const sessions = { donor: await login('donor'), ngo: await login('ngo'), admin: await login('admin') };
    // Real ids for detail pages: the demo donor's accepted donation, a request the NGO received.
    const donations = (await apiGet(sessions.donor, '/donations?pageSize=50')).items;
    const accepted = donations.find((d) => d.status === 'ACCEPTED') ?? donations[0];
    const request =
      (await apiGet(sessions.ngo, '/ngo/requests?status=pending')).items[0] ?? (await apiGet(sessions.ngo, '/ngo/requests?status=accepted')).items[0];

    console.log(name);
    const guest = await pageFor(browser, viewport, null);
    await shot(guest, '/', `${name}-01-landing`, { waitFor: 'h1' });
    await shot(guest, '/organizations', `${name}-02-directory`, { waitFor: 'h1' });
    await shot(guest, '/login', `${name}-03-login`, { waitFor: 'form' });
    await guest.context().close();

    const donor = await pageFor(browser, viewport, sessions.donor);
    await shot(donor, '/donor', `${name}-04-donor-home`, { waitFor: 'main h1, main h2' });
    await shot(donor, '/donor/donate', `${name}-05-donate-items`, { waitFor: '[role=spinbutton]' });
    if (accepted) await shot(donor, `/donor/donations/${accepted.id}`, `${name}-06-donation-detail`, { waitFor: 'main h1' });
    await shot(donor, '/donor/history', `${name}-07-donor-history`, { waitFor: 'main h1' });
    await donor.context().close();

    const ngo = await pageFor(browser, viewport, sessions.ngo);
    await shot(ngo, '/ngo/requests', `${name}-08-ngo-inbox`, { waitFor: 'main h1' });
    if (request) await shot(ngo, `/ngo/requests/${request.donationId}`, `${name}-09-ngo-request`, { waitFor: 'main h1' });
    await shot(ngo, '/ngo/pickups', `${name}-10-ngo-pickups`, { waitFor: 'main h1' });
    await ngo.context().close();

    const admin = await pageFor(browser, viewport, sessions.admin);
    await shot(admin, '/admin', `${name}-11-admin-dashboard`, { waitFor: 'main h1', full: name === 'desktop' });
    await shot(admin, '/admin/verifications', `${name}-12-admin-verification`, { waitFor: 'main h1' });
    await shot(admin, '/admin/donations', `${name}-13-admin-donations`, { waitFor: 'main h1' });
    await shot(admin, '/admin/complaints', `${name}-14-admin-complaints`, { waitFor: 'main h1' });
    await admin.context().close();
  }
  console.log(`Saved to ${OUT}/`);
} finally {
  await browser.close();
}
