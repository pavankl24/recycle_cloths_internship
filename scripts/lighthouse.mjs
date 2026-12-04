#!/usr/bin/env node
/**
 * Lighthouse (mobile) for the landing page, the login page and the donor
 * dashboard. Scores are the MEDIAN of several runs per page.
 *
 *   node scripts/lighthouse.mjs [siteUrl] [apiUrl] [runs]
 *   defaults: http://localhost:8790  http://localhost:8787  3
 *
 * Measure the BUILT site (npm run build --workspace frontend, then
 * npx wrangler dev --config frontend/wrangler.jsonc --port 8790), not the Vite
 * dev server. The donor dashboard signs in as a demo donor: it reads
 * DEMO_PASSWORD from backend/.env (or the environment) and never prints it.
 * Results: docs/perf/lighthouse-<label>.json and a Markdown table.
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import * as chromeLauncher from 'chrome-launcher';
import lighthouse from 'lighthouse';
import puppeteer from 'puppeteer-core';

const site = (process.argv[2] ?? 'http://localhost:8790').replace(/\/$/, '');
const api = (process.argv[3] ?? 'http://localhost:8787').replace(/\/$/, '');
const RUNS = Number(process.argv[4] ?? 3);
const label = process.env.LH_LABEL ?? 'local';
const DEMO_DONOR = process.env.LH_DONOR_EMAIL ?? 'demo.donor.kavya@example.com';
if (existsSync('backend/.env')) process.loadEnvFile('backend/.env');

const CATEGORIES = ['performance', 'accessibility', 'best-practices'];
const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

/** Signs in through the API and puts the refresh token where the app looks for it. */
async function signIn(page) {
  const password = process.env.DEMO_PASSWORD;
  if (!password) throw new Error('DEMO_PASSWORD is not set; cannot sign in as the demo donor.');
  const res = await fetch(`${api}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: site },
    body: JSON.stringify({ email: DEMO_DONOR, password }),
  });
  if (!res.ok) throw new Error(`Demo donor login failed (${res.status}).`);
  const s = await res.json();
  await page.goto(`${site}/login`, { waitUntil: 'networkidle0' });
  await page.evaluate((v) => sessionStorage.setItem('dr.refresh', v), JSON.stringify({ refreshToken: s.refreshToken, refreshExpiresAt: Date.parse(s.refreshExpiresAt) }));
}

const pages = [
  { name: 'Landing', path: '/' },
  { name: 'Login', path: '/login' },
  { name: 'Donor dashboard', path: '/donor', auth: true },
];

const chrome = await chromeLauncher.launch({ chromeFlags: ['--headless=new', '--no-first-run'] });
const results = [];
try {
  const browser = await puppeteer.connect({ browserURL: `http://127.0.0.1:${chrome.port}` });
  for (const p of pages) {
    const runs = [];
    for (let i = 0; i < RUNS; i++) {
      // Lighthouse occasionally fails to record a trace (e.g. NO_NAVSTART); retry that run.
      let lhr;
      for (let attempt = 1; ; attempt++) {
        const page = await browser.newPage();
        if (p.auth) await signIn(page);
        ({ lhr } = await lighthouse(
          `${site}${p.path}`,
          { port: chrome.port, output: 'json', logLevel: 'error', onlyCategories: CATEGORIES, disableStorageReset: !!p.auth },
          undefined,
          page,
        ));
        await page.close();
        if (!lhr.runtimeError) break;
        if (attempt >= 3) throw new Error(`${p.name}: ${lhr.runtimeError.message}`);
      }
      runs.push(lhr);
    }
    const score = (c) => median(runs.map((r) => Math.round((r.categories[c].score ?? 0) * 100)));
    const metric = (id) => median(runs.map((r) => r.audits[id]?.numericValue ?? NaN));
    const last = runs[runs.length - 1];
    results.push({
      page: p.name,
      url: `${site}${p.path}`,
      finalUrl: last.finalDisplayedUrl,
      runs: RUNS,
      scores: { performance: score('performance'), accessibility: score('accessibility'), bestPractices: score('best-practices') },
      metrics: {
        fcpMs: Math.round(metric('first-contentful-paint')),
        lcpMs: Math.round(metric('largest-contentful-paint')),
        tbtMs: Math.round(metric('total-blocking-time')),
        cls: Number(metric('cumulative-layout-shift').toFixed(3)),
        siMs: Math.round(metric('speed-index')),
      },
      // Audits that did not pass in the last run (to fix or explain).
      failing: Object.values(last.audits)
        .filter((a) => a.score !== null && a.score < 0.9 && a.scoreDisplayMode !== 'informative' && a.scoreDisplayMode !== 'notApplicable' && a.scoreDisplayMode !== 'manual')
        .map((a) => {
          const nodes = (a.details?.items ?? [])
            .map((it) => it.node?.snippet ?? it.node?.selector)
            .filter(Boolean)
            .slice(0, 4);
          return `${a.id}: ${a.title}${a.displayValue ? ` (${a.displayValue})` : ''}${nodes.length ? `\n      ${nodes.join('\n      ')}` : ''}`;
        }),
      environment: { lighthouse: last.lighthouseVersion, userAgent: last.environment.hostUserAgent, formFactor: last.configSettings.formFactor, throttling: last.configSettings.throttlingMethod },
    });
  }
  await browser.disconnect();
} finally {
  await chrome.kill();
}

mkdirSync('docs/perf', { recursive: true });
writeFileSync(`docs/perf/lighthouse-${label}.json`, JSON.stringify({ label, at: new Date().toISOString(), site, results }, null, 2));
console.log(`\nLighthouse ${results[0]?.environment.lighthouse}, ${results[0]?.environment.formFactor}, ${results[0]?.environment.throttling} throttling, median of ${RUNS}\n`);
console.log('| Page | Performance | Accessibility | Best practices | FCP | LCP | TBT | CLS |');
console.log('| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |');
for (const r of results) {
  const m = r.metrics;
  console.log(`| ${r.page} | ${r.scores.performance} | ${r.scores.accessibility} | ${r.scores.bestPractices} | ${(m.fcpMs / 1000).toFixed(1)} s | ${(m.lcpMs / 1000).toFixed(1)} s | ${m.tbtMs} ms | ${m.cls} |`);
}
for (const r of results) if (r.failing.length) console.log(`\n${r.page} — below 0.9:\n  ${r.failing.join('\n  ')}`);
