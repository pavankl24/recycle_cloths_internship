#!/usr/bin/env node
/**
 * Load test for three paths: login, NGO directory search, donation create.
 *
 *   node scripts/load-test.mjs [apiUrl] [seconds] [connections]
 *   defaults: http://localhost:8788  20  10
 *
 * Run it against an API whose per-minute rate limits are raised, otherwise
 * you only measure 429 responses (see docs/PERFORMANCE.md for the exact
 * command). It registers a fresh test donor, adds an address, runs the three
 * scenarios one after another, then deletes the test account through
 * DELETE /donor/account (which also removes the drafts it created).
 * Results: docs/perf/load-<label>.json and a Markdown table.
 *
 * Never point this at production: it creates accounts and data.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import autocannon from 'autocannon';

const api = (process.argv[2] ?? 'http://localhost:8788').replace(/\/$/, '');
const duration = Number(process.argv[3] ?? 20);
const connections = Number(process.argv[4] ?? 10);
const label = process.env.LOAD_LABEL ?? 'local';
if (/workers\.dev|https:\/\//.test(api) && !process.env.LOAD_ALLOW_REMOTE) {
  console.error('Refusing to load-test a remote URL (set LOAD_ALLOW_REMOTE=1 if you really mean it).');
  process.exit(1);
}

const json = async (path, init = {}) => {
  const res = await fetch(`${api}${path}`, { ...init, headers: { 'Content-Type': 'application/json', ...init.headers } });
  const body = res.status === 204 ? null : await res.json();
  if (!res.ok) throw new Error(`${init.method ?? 'GET'} ${path} → ${res.status} ${JSON.stringify(body)}`);
  return body;
};

// ── Test account ─────────────────────────────────────────────────────────────
const email = `loadtest.${Date.now()}@example.test`;
const password = randomBytes(18).toString('base64url');
const reg = await json('/auth/register', { method: 'POST', body: JSON.stringify({ role: 'donor', name: 'Load Test', email, phone: '+919000099900', password }) });
const auth = { Authorization: `Bearer ${reg.token}` };
const { address } = await json('/addresses', {
  method: 'POST',
  headers: auth,
  body: JSON.stringify({ label: 'Home', line1: '1, Load Test Road', city: 'Bengaluru', pincode: '560001' }),
});
const categories = (await json('/categories')).categories;
const categoryId = categories[0].children?.[0]?.id ?? categories[0].id;

const scenarios = [
  { name: 'Login', method: 'POST', path: '/auth/login', body: JSON.stringify({ email, password }) },
  { name: 'NGO directory search', method: 'GET', path: '/organizations?city=Bengaluru&pageSize=12' },
  {
    name: 'Create donation (draft)',
    method: 'POST',
    path: '/donations',
    headers: auth,
    body: JSON.stringify({ items: [{ categoryId, quantity: 3, condition: 'good', notes: 'Load test' }], pickupAddressId: address.id }),
  },
];

const results = [];
try {
  for (const s of scenarios) {
    const r = await autocannon({
      url: `${api}${s.path}`,
      method: s.method,
      body: s.body,
      headers: { 'Content-Type': 'application/json', ...s.headers },
      connections,
      duration,
    });
    results.push({
      scenario: s.name,
      request: `${s.method} ${s.path.split('?')[0]}`,
      connections,
      durationSeconds: duration,
      requests: r.requests.total,
      requestsPerSecond: r.requests.average,
      latencyMs: { p50: r.latency.p50, p90: r.latency.p90, p97_5: r.latency.p97_5, p99: r.latency.p99, max: r.latency.max },
      non2xx: r.non2xx,
      errors: r.errors,
      timeouts: r.timeouts,
    });
  }
} finally {
  // Remove the test account and everything it created (drafts are deleted).
  await json('/donor/account', { method: 'DELETE', headers: auth, body: JSON.stringify({ password, confirm: 'DELETE' }) }).catch((e) =>
    console.error('Cleanup failed:', e.message),
  );
}

mkdirSync('docs/perf', { recursive: true });
writeFileSync(`docs/perf/load-${label}.json`, JSON.stringify({ label, at: new Date().toISOString(), api, results }, null, 2));
console.log(`\n${connections} connections, ${duration} s per scenario, against ${api}\n`);
console.log('| Scenario | Requests | Req/s | p50 | p90 | p99 | Max | Non-2xx | Errors |');
console.log('| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |');
for (const r of results) {
  const l = r.latencyMs;
  console.log(`| ${r.scenario} | ${r.requests} | ${r.requestsPerSecond.toFixed(1)} | ${l.p50} ms | ${l.p90} ms | ${l.p99} ms | ${l.max} ms | ${r.non2xx} | ${r.errors + r.timeouts} |`);
}
