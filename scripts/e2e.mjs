#!/usr/bin/env node
/**
 * End-to-end acceptance run through the REAL UI (Playwright + installed Chrome)
 * against a running site and API:
 *
 *   register donor + NGO → NGO onboarding → admin verifies → donor donates and
 *   sends → NGO accepts and proposes a slot → donor accepts the slot → NGO marks
 *   collected and distributed → donor rates → donor reports a problem → admin
 *   resolves it → admin KPI dashboard → CSV download
 *
 *   node scripts/e2e.mjs [siteUrl] [apiUrl]     (defaults :8790 and :8787)
 *
 * The admin step signs in as the demo admin (DEMO_ADMIN_PASSWORD from
 * backend/.env, never printed). New donor/NGO accounts use @example.test
 * emails and a random password. A screenshot per step goes to
 * docs/e2e/<step>.png and a summary to docs/e2e/result.json.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { chromium } from 'playwright';

const site = (process.argv[2] ?? 'http://localhost:8790').replace(/\/$/, '');
if (existsSync('backend/.env')) process.loadEnvFile('backend/.env');
const OUT = 'docs/e2e';
mkdirSync(OUT, { recursive: true });
// Start clean: screenshots from an earlier run must not be mistaken for this one.
for (const f of readdirSync(OUT)) if (f.endsWith('.png')) rmSync(`${OUT}/${f}`);

const run = Date.now().toString(36);
const password = `E2e-${randomBytes(9).toString('base64url')}`;
const donorEmail = `e2e.donor.${run}@example.test`;
const ngoEmail = `e2e.ngo.${run}@example.test`;
const orgName = `E2E Seva Trust ${run}`;
const steps = [];
let stepNo = 0;

const browser = await chromium.launch({ channel: 'chrome', headless: process.env.HEADED ? false : true });
const newPage = async () => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, acceptDownloads: true, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  return page;
};

/** On failure: list what IS on the page, to fix selectors quickly. */
async function dump(page) {
  const names = async (role) =>
    (await page.getByRole(role).all()).length
      ? await Promise.all((await page.getByRole(role).all()).slice(0, 40).map((l) => l.getAttribute('aria-label').then((a) => a ?? l.innerText().catch(() => '')).catch(() => '')))
      : [];
  console.error(`  url: ${page.url()}`);
  const fields = await page.locator('input, select, textarea').evaluateAll((els) =>
    els.map((e) => `${e.tagName.toLowerCase()}${e.type ? `[${e.type}]` : ''}:${(e.labels?.[0]?.textContent ?? e.getAttribute('aria-label') ?? e.name ?? '').replace(/\s+/g, ' ').trim()}`),
  );
  if (fields.length) console.error(`  fields: ${fields.slice(0, 30).join(' | ')}`);
  for (const role of ['heading', 'button', 'link', 'radio', 'checkbox']) {
    const n = (await names(role)).map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
    if (n.length) console.error(`  ${role}s: ${n.slice(0, 30).join(' | ')}`);
  }
}

async function step(name, page, fn) {
  stepNo++;
  const id = `${String(stepNo).padStart(2, '0')}-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  const t = Date.now();
  try {
    const detail = await fn();
    await page.screenshot({ path: `${OUT}/${id}.png` });
    steps.push({ step: stepNo, name, ok: true, ms: Date.now() - t, ...(detail ? { detail } : {}) });
    console.log(`✔ ${stepNo}. ${name}${detail ? ` — ${detail}` : ''}`);
  } catch (err) {
    await page.screenshot({ path: `${OUT}/${id}-FAILED.png` }).catch(() => undefined);
    steps.push({ step: stepNo, name, ok: false, error: String(err.message).split('\n')[0] });
    console.error(`✘ ${stepNo}. ${name}: ${String(err.message).split('\n')[0]}`);
    await dump(page);
    throw err;
  }
}

const button = (page, name) => page.getByRole('button', { name }).first();
/** A form field by the start of its label (labels read e.g. "Password* (required)"). */
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const field = (page, start) => page.getByLabel(new RegExp(`^${escapeRe(start)}`, 'i')).first();

async function register(page, role, name, email, phone) {
  await page.goto(`${site}/register?role=${role}`);
  await page.getByLabel(/full name|your name/i).first().fill(name);
  await field(page, 'Email').fill(email);
  await field(page, 'Mobile number').fill(phone);
  await field(page, 'Password').fill(password);
  await button(page, /create account/i).click();
  await page.waitForURL(/\/welcome|\/ngo|\/donor/);
  // Skip the optional welcome setup.
  if (page.url().includes('/welcome')) await button(page, /skip setup/i).click();
}

async function login(page, email, pw) {
  await page.goto(`${site}/login`);
  await field(page, 'Email').fill(email);
  await field(page, 'Password').fill(pw);
  await button(page, /^log in$/i).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
}

let failed = false;
const donor = await newPage();
const ngo = await newPage();
const admin = await newPage();
try {
  await step('Donor registers', donor, async () => {
    await register(donor, 'donor', 'Asha E2E', donorEmail, '9000012345');
    return new URL(donor.url()).pathname;
  });

  await step('NGO registers', ngo, async () => {
    await register(ngo, 'ngo', 'Ravi E2E', ngoEmail, '9000067890');
    return new URL(ngo.url()).pathname;
  });

  await step('NGO completes onboarding', ngo, async () => {
    await ngo.goto(`${site}/ngo/onboarding`);
    // The wizard spreads these over several steps: fill whatever is on screen,
    // then Continue, until "Submit for review" appears.
    const values = {
      'Organization name': orgName,
      'NGO Darpan ID': 'KA/2021/0012345',
      'Tell donors about your work': 'We collect clothes and household items and give them to families in need in Bengaluru.',
      'Contact person': 'Ravi E2E',
      'Contact mobile': '9000067890',
      'Address (building & street)': '12, Test Street, Indiranagar',
      'City': 'Bengaluru',
      'PIN code': '560038',
    };
    for (let i = 0; i < 6; i++) {
      await ngo.waitForTimeout(300);
      const type = ngo.getByRole('radio', { name: /^NGO/ }).first();
      if ((await type.count()) && !(await type.isChecked())) await type.check({ force: true });
      for (const [label, value] of Object.entries(values)) {
        const f = field(ngo, label);
        if ((await f.count()) && (await f.isVisible()) && !(await f.inputValue())) await f.fill(value);
      }
      const clothes = ngo.getByRole('checkbox', { name: /^all clothes/i }).first();
      if ((await clothes.count()) && !(await clothes.isChecked())) await clothes.check({ force: true });
      if (await button(ngo, /submit for review/i).isVisible().catch(() => false)) break;
      await button(ngo, /^continue$/i).click();
    }
    await button(ngo, /submit for review/i).click();
    await ngo.getByText(/under review|pending|submitted/i).first().waitFor();
    return orgName;
  });

  await step('Admin approves the organization', admin, async () => {
    await login(admin, 'demo.admin@example.org', process.env.DEMO_ADMIN_PASSWORD);
    await admin.goto(`${site}/admin/verifications`);
    await button(admin, `Review ${orgName}`).click();
    await button(admin, /^approve$/i).click();
    await button(admin, /approve & notify/i).click();
    await admin.getByText(/verified|approved/i).first().waitFor();
    return 'verified';
  });

  let donationUrl = '';
  await step('Donor creates and sends a donation', donor, async () => {
    await donor.goto(`${site}/donor/donate`);
    // Step 1: items (quantity via the drum: type 12 through tap-to-type)
    await field(donor, 'What is it?').selectOption({ label: 'Clothes › Men' });
    await donor.getByRole('spinbutton').first().focus();
    await donor.keyboard.press('Enter');
    await donor.getByRole('textbox', { name: /^Type/ }).fill('12');
    await donor.keyboard.press('Enter');
    await button(donor, /^continue$/i).click();
    // Step 2: pickup address (new donor: add one)
    await button(donor, /add your pickup address|add a new address/i).click();
    await field(donor, 'House / flat and street').fill('5, Lake View Road, Indiranagar');
    await field(donor, 'City').fill('Bengaluru');
    await field(donor, 'PIN code').fill('560038');
    await button(donor, /^save address$/i).click();
    await button(donor, /^continue$/i).click();
    // Step 3: choose the newly verified organization
    const card = donor.getByRole('heading', { name: orgName }).locator('xpath=ancestor::*[.//button[normalize-space()="Choose"]][1]');
    await card.getByRole('button', { name: /^choose$/i }).click();
    await button(donor, /^continue$/i).click();
    // Step 4: review and send
    await button(donor, /^send request$/i).click();
    await donor.waitForURL(/\/donor\/donations\/[0-9a-f-]{36}/);
    donationUrl = donor.url();
    await donor.getByText(/requested|waiting/i).first().waitFor();
    return `12 items, sent to ${orgName}`;
  });

  await step('NGO accepts the request', ngo, async () => {
    await ngo.goto(`${site}/ngo/requests`);
    await ngo.getByRole('link', { name: /Asha/ }).first().click();
    await button(ngo, /^accept donation$/i).click();
    await field(ngo, 'Note for the donor').fill('Thank you! We will call before coming.');
    await ngo.getByRole('dialog').getByRole('button', { name: /^accept donation$/i }).click();
    await ngo.getByText('5, Lake View Road, Indiranagar').first().waitFor(); // address now visible
    return 'accepted; donor address and phone now visible';
  });

  await step('NGO proposes a pickup time', ngo, async () => {
    await button(ngo, /propose a pickup time/i).click();
    const tomorrow = new Date(Date.now() + 330 * 60_000 + 86_400_000).toISOString().slice(0, 10);
    await field(ngo, 'Date').fill(tomorrow);
    await ngo.locator('fieldset:has(legend:text("Time window")) button:not([disabled])').first().click();
    await button(ngo, /^propose time$/i).click();
    await ngo.getByText(/waiting for|proposed/i).first().waitFor();
    return `slot on ${tomorrow}`;
  });

  await step('Donor accepts the pickup time', donor, async () => {
    await donor.goto(donationUrl);
    await button(donor, /^accept this time$/i).click();
    await donor.getByText(/scheduled/i).first().waitFor();
    return 'SCHEDULED';
  });

  await step('NGO marks collected', ngo, async () => {
    await ngo.reload();
    await button(ngo, /^mark collected$/i).click();
    await ngo.getByRole('dialog').getByRole('button', { name: /^mark collected$/i }).click();
    await ngo.getByText(/collected/i).first().waitFor();
    return 'COLLECTED';
  });

  await step('NGO marks distributed', ngo, async () => {
    await button(ngo, /^mark distributed$/i).click();
    await field(ngo, 'People helped').fill('4');
    await ngo.getByRole('dialog').getByRole('button', { name: /^mark distributed$/i }).click();
    await ngo.getByText(/distributed/i).first().waitFor();
    return 'DISTRIBUTED, 4 people helped';
  });

  await step('Donor rates the donation', donor, async () => {
    await donor.goto(donationUrl);
    await donor.getByRole('radio', { name: /^5 stars/ }).check({ force: true });
    await field(donor, 'Comment').fill('Friendly and on time.');
    await button(donor, /^submit rating$/i).click();
    await donor.getByText(/your rating/i).first().waitFor();
    return '5 stars';
  });

  await step('Donor reports a problem', donor, async () => {
    await button(donor, /^report a problem$/i).click();
    await field(donor, 'What went wrong?').selectOption({ index: 1 });
    await field(donor, 'Tell us what happened').fill('One bag was left behind at the gate by mistake.');
    await button(donor, /^send report$/i).click();
    await donor.getByText(/report|review/i).first().waitFor();
    return 'complaint raised';
  });

  await step('Admin resolves the complaint', admin, async () => {
    await admin.goto(`${site}/admin/complaints`);
    await admin.getByRole('button', { name: new RegExp(escapeRe(orgName)) }).first().click();
    await field(admin, 'Resolution note').fill('Spoke to both sides; the NGO collected the remaining bag.');
    await button(admin, /^resolve$/i).click();
    await admin.getByText(/resolved/i).first().waitFor();
    return 'resolved';
  });

  await step('Admin KPI dashboard shows the activity', admin, async () => {
    await admin.goto(`${site}/admin`);
    await admin.getByRole('heading', { name: 'Dashboard' }).waitFor();
    await admin.getByText(/donations created/i).first().waitFor();
    return 'dashboard loaded';
  });

  await step('Admin downloads the donations CSV', admin, async () => {
    const download = admin.waitForEvent('download');
    await admin.getByRole('button', { name: /^donations$/i }).last().click();
    const file = await download;
    const path = `${process.env.TEMP ?? '/tmp'}/e2e-donations.csv`;
    await file.saveAs(path); // contains names: kept outside the repository
    const text = readFileSync(path, 'utf8');
    const lines = text.trim().split(/\r?\n/);
    if (!text.includes(orgName)) throw new Error('the CSV does not contain the new donation');
    return `${file.suggestedFilename()}: ${lines.length - 1} rows, includes the new donation`;
  });
} catch {
  failed = true;
} finally {
  writeFileSync(`${OUT}/result.json`, JSON.stringify({ at: new Date().toISOString(), site, accounts: { donorEmail, ngoEmail, orgName }, passed: !failed, steps }, null, 2));
  await browser.close();
}
console.log(failed ? '\nE2E FAILED' : `\nE2E passed: ${steps.length} steps`);
process.exit(failed ? 1 : 0);
