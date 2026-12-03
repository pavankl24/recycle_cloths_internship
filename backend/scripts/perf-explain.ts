/**
 * Query performance report (docs/PERFORMANCE.md).
 *
 * Runs the API's heaviest read paths through the REAL service functions,
 * records every SQL statement they send, then runs
 * EXPLAIN (ANALYZE, BUFFERS) on each and times each scenario end to end.
 *
 *   DATABASE_URL=<perf database> npx tsx scripts/perf-explain.ts <label>
 *
 * Writes docs/perf/explain-<label>.json (plans + timings) and prints a
 * Markdown summary. Run it before and after an index change to compare.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createDb, type Db } from '../src/db/client';
import * as notificationsRepo from '../src/db/notifications.repo';
import * as statsRepo from '../src/db/stats.repo';
import { adminDonationsQuery, adminDonorsQuery, kpiQuery, timeseriesQuery } from '../src/schemas/admin';
import { donorListQuery, ngoListQuery } from '../src/schemas/donations';
import { publicListQuery } from '../src/schemas/organizations';
import { historyQuery } from '../src/schemas/scheduling';
import * as monitor from '../src/services/adminMonitor.service';
import * as complaints from '../src/services/complaints.service';
import * as donorService from '../src/services/donations.service';
import * as kpi from '../src/services/kpi.service';
import * as ngoService from '../src/services/ngoRequests.service';
import * as orgService from '../src/services/organizations.service';
import { initFieldCrypto, loadEnv, requireEnv } from './env';

loadEnv();
await initFieldCrypto();
const label = process.argv[2] ?? 'run';
const RUNS = 7;

interface Captured {
  sql: string;
  params: unknown[];
}

/** A Db that records statements (reads only are EXPLAINed later). */
function recording(inner: Db, sink: Captured[]): Db {
  const db: Db = {
    query: (text, params = []) => {
      // Copy: some services keep pushing to the same array for their next query.
      sink.push({ sql: text, params: [...params] });
      return inner.query(text, params);
    },
    transaction: (fn) => inner.transaction(() => fn(db)),
    close: () => inner.close(),
  };
  return db;
}

const base = createDb(requireEnv('DATABASE_URL'));

// Realistic actors: the busiest donor and organization in the dataset.
const busiestDonor = (await base.query<{ id: string }>(
  `SELECT donor_id AS id FROM donations GROUP BY donor_id ORDER BY count(*) DESC LIMIT 1`,
))[0]!.id;
const busiestNgo = (await base.query<{ user_id: string; city: string }>(
  `SELECT o.user_id, o.city FROM organizations o JOIN donations d ON d.org_id = o.id
    WHERE o.verification_status = 'verified' AND NOT o.suspended
    GROUP BY o.id ORDER BY count(*) DESC LIMIT 1`,
))[0]!;
const anyUser = (await base.query<{ id: string }>(`SELECT user_id AS id FROM notifications GROUP BY user_id ORDER BY count(*) DESC LIMIT 1`))[0]?.id ?? busiestDonor;
const counts = (await base.query<Record<string, number>>(
  `SELECT (SELECT count(*)::int FROM donations) AS donations, (SELECT count(*)::int FROM users) AS users,
          (SELECT count(*)::int FROM organizations) AS organizations, (SELECT count(*)::int FROM status_history) AS status_history,
          (SELECT count(*)::int FROM donation_items) AS donation_items, (SELECT count(*)::int FROM collection_requests) AS collection_requests,
          (SELECT count(*)::int FROM notifications) AS notifications`,
))[0]!;

const scenarios: { name: string; route: string; run: (db: Db) => Promise<unknown> }[] = [
  { name: 'NGO directory (city filter)', route: 'GET /organizations?city=Bengaluru', run: (db) => orgService.listPublic(db, publicListQuery.parse({ city: 'Bengaluru' })) },
  { name: 'NGO directory (text search + category)', route: 'GET /organizations?q=seva&category=1', run: (db) => orgService.listPublic(db, publicListQuery.parse({ q: 'seva', category: '1' })) },
  { name: 'Donor: my donations', route: 'GET /donations', run: (db) => donorService.list(db, busiestDonor, donorListQuery.parse({})) },
  { name: 'Donor: history', route: 'GET /donations/history', run: (db) => donorService.history(db, busiestDonor, historyQuery.parse({})) },
  { name: 'NGO: request inbox', route: 'GET /ngo/requests', run: (db) => ngoService.inbox(db, busiestNgo.user_id, ngoListQuery.parse({ status: 'accepted' })) },
  { name: 'NGO: history', route: 'GET /ngo/history', run: (db) => ngoService.history(db, busiestNgo.user_id, historyQuery.parse({})) },
  { name: 'NGO: pickups', route: 'GET /ngo/pickups', run: (db) => ngoService.upcomingPickups(db, busiestNgo.user_id) },
  { name: 'Admin: donation monitor', route: 'GET /admin/donations', run: (db) => monitor.listDonations(db, adminDonationsQuery.parse({})) },
  { name: 'Admin: donation monitor (search)', route: 'GET /admin/donations?search=pune', run: (db) => monitor.listDonations(db, adminDonationsQuery.parse({ search: 'pune' })) },
  { name: 'Admin: donors', route: 'GET /admin/donors', run: (db) => monitor.listDonors(db, adminDonorsQuery.parse({})) },
  { name: 'Admin: complaints', route: 'GET /admin/complaints', run: (db) => complaints.adminList(db, { page: 1, pageSize: 20 } as never) },
  { name: 'Admin: KPI cards', route: 'GET /admin/kpis', run: (db) => kpi.kpis(db, kpiQuery.parse({})) },
  { name: 'Admin: KPI time series', route: 'GET /admin/kpis/timeseries', run: (db) => kpi.timeseries(db, timeseriesQuery.parse({})) },
  { name: 'Admin: KPI breakdowns', route: 'GET /admin/kpis/breakdowns', run: (db) => kpi.breakdowns(db, kpiQuery.parse({})) },
  { name: 'Public impact stats', route: 'GET /stats/public', run: (db) => statsRepo.publicStats(db) },
  { name: 'Notifications', route: 'GET /notifications', run: (db) => notificationsRepo.list(db, anyUser, 1, 12, false) },
];

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;
const BIG = new Set(['donations', 'status_history', 'donation_items', 'collection_requests', 'users', 'addresses', 'notifications', 'slot_proposals', 'ratings', 'complaints']);

interface PlanNode {
  'Node Type': string;
  'Relation Name'?: string;
  'Index Name'?: string;
  'Actual Rows'?: number;
  'Actual Loops'?: number;
  Plans?: PlanNode[];
}
function walk(n: PlanNode, out: PlanNode[] = []): PlanNode[] {
  out.push(n);
  for (const c of n.Plans ?? []) walk(c, out);
  return out;
}

const results = [];
for (const s of scenarios) {
  // Warm-up (also captures the statements), then timed runs.
  const captured: Captured[] = [];
  await s.run(recording(base, captured));
  const times: number[] = [];
  for (let i = 0; i < RUNS; i++) {
    const t = performance.now();
    await s.run(base);
    times.push(performance.now() - t);
  }

  const statements = [];
  for (const c of captured) {
    if (!/^\s*(SELECT|WITH)\b/i.test(c.sql)) continue;
    const plan = (await base.query<{ 'QUERY PLAN': [{ Plan: PlanNode; 'Planning Time': number; 'Execution Time': number }] }>(
      `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${c.sql}`,
      c.params,
    ))[0]!['QUERY PLAN'][0];
    const nodes = walk(plan.Plan);
    const seqScans = nodes
      .filter((n) => n['Node Type'] === 'Seq Scan' && n['Relation Name'] && BIG.has(n['Relation Name']))
      .map((n) => `${n['Relation Name']}(${(n['Actual Rows'] ?? 0) * (n['Actual Loops'] ?? 1)} rows)`);
    statements.push({
      sql: c.sql.replace(/\s+/g, ' ').trim(),
      planningMs: plan['Planning Time'],
      executionMs: plan['Execution Time'],
      seqScans,
      indexes: [...new Set(nodes.map((n) => n['Index Name']).filter(Boolean))],
      plan: plan.Plan,
    });
  }
  const dbMs = statements.reduce((a, x) => a + x.executionMs, 0);
  results.push({ name: s.name, route: s.route, medianMs: median(times), maxMs: Math.max(...times), queries: captured.length, dbExecutionMs: dbMs, statements });
}
await base.close();

const out = fileURLToPath(new URL(`../../docs/perf/explain-${label}.json`, import.meta.url));
mkdirSync(fileURLToPath(new URL('../../docs/perf/', import.meta.url)), { recursive: true });
writeFileSync(out, JSON.stringify({ label, at: new Date().toISOString(), counts, runs: RUNS, results }, null, 2));

console.log(`\n${label}: ${Object.entries(counts).map(([k, v]) => `${k}=${v}`).join(', ')}\n`);
console.log('| Scenario | Route | Queries | Median ms | Max ms | Sum of EXPLAIN exec ms | Seq scans on large tables |');
console.log('| --- | --- | ---: | ---: | ---: | ---: | --- |');
for (const r of results) {
  const seq = [...new Set(r.statements.flatMap((x) => x.seqScans))].join(', ') || '–';
  console.log(`| ${r.name} | \`${r.route}\` | ${r.queries} | ${r.medianMs.toFixed(1)} | ${r.maxMs.toFixed(1)} | ${r.dbExecutionMs.toFixed(1)} | ${seq} |`);
}
console.log(`\nWrote ${out}`);
