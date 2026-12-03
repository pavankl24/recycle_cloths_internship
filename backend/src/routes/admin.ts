import { Hono, type Context } from 'hono';
import { createDb } from '../db/client';
import * as stats from '../db/stats.repo';
import { cachedJson } from '../lib/cache';
import { errors } from '../lib/errors';
import { uuidParamOrNotFound, validate } from '../lib/validate';
import { requireRole } from '../middleware/auth';
import { limitWrites } from '../middleware/rateLimit';
import {
  adminComplaintsQuery,
  adminDonationsQuery,
  adminDonorsQuery,
  categoryActiveSchema,
  complaintActionSchema,
  createCategorySchema,
  kpiQuery,
  reorderCategoriesSchema,
  suspendSchema,
  timeseriesQuery,
  updateCategorySchema,
} from '../schemas/admin';
import { adminListQuery, verifySchema } from '../schemas/organizations';
import * as monitor from '../services/adminMonitor.service';
import * as categories from '../services/categories.service';
import * as complaints from '../services/complaints.service';
import * as kpi from '../services/kpi.service';
import * as reports from '../services/reports.service';
import * as verification from '../services/verification.service';
import type { AppEnv } from '../types';

/** /admin: every route is admin-only; every write is audit-logged by its service. */
export const adminRoutes = new Hono<AppEnv>();

adminRoutes.use('*', requireRole('admin'), limitWrites('admin'));

const KPI_TTL = 60;
const idOf = (raw: string | undefined, what: string) => uuidParamOrNotFound(raw, what);
const intId = (raw: string | undefined) => {
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) throw errors.notFound('Category not found.');
  return n;
};

/** CSV streams need their own connection (see reports.service). */
const streamDb = (c: Context<AppEnv>) => createDb(c.env.HYPERDRIVE?.connectionString ?? c.env.DATABASE_URL!);
const csv = (body: ReadableStream<Uint8Array>, name: string) =>
  new Response(body, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${name}-${new Date().toISOString().slice(0, 10)}.csv"`,
      'Cache-Control': 'private, no-store',
    },
  });

adminRoutes.get('/stats', async (c) => c.json(await stats.adminStats(c.var.db)));

// ── Organizations ───────────────────────────────────────────────────────────

adminRoutes.get('/organizations', validate('query', adminListQuery), async (c) => {
  return c.json(await verification.queue(c.var.db, c.req.valid('query')));
});

adminRoutes.get('/organizations/:id', async (c) => {
  return c.json(await verification.detail(c.var.db, idOf(c.req.param('id'), 'Organization not found.')));
});

adminRoutes.patch('/organizations/:id/verify', validate('json', verifySchema), async (c) => {
  const id = idOf(c.req.param('id'), 'Organization not found.');
  return c.json(await verification.decide(c.var.db, c.var.auth.sub, id, c.req.valid('json')));
});

adminRoutes.patch('/organizations/:id/suspend', validate('json', suspendSchema), async (c) => {
  const id = idOf(c.req.param('id'), 'Organization not found.');
  await monitor.setSuspended(c.var.db, c.var.auth.sub, id, true, c.req.valid('json').reason);
  return c.json(await verification.detail(c.var.db, id));
});

adminRoutes.patch('/organizations/:id/unsuspend', validate('json', suspendSchema), async (c) => {
  const id = idOf(c.req.param('id'), 'Organization not found.');
  await monitor.setSuspended(c.var.db, c.var.auth.sub, id, false, c.req.valid('json').reason);
  return c.json(await verification.detail(c.var.db, id));
});

// ── Donations and donors ────────────────────────────────────────────────────

adminRoutes.get('/donations', validate('query', adminDonationsQuery), async (c) => {
  return c.json(await monitor.listDonations(c.var.db, c.req.valid('query')));
});

adminRoutes.get('/donations/:id', async (c) => {
  return c.json(await monitor.donationDetail(c.var.db, idOf(c.req.param('id'), 'Donation not found.')));
});

adminRoutes.patch('/donations/:id/clear-flag', async (c) => {
  return c.json(await monitor.clearFlag(c.var.db, c.var.auth.sub, idOf(c.req.param('id'), 'Donation not found.')));
});

adminRoutes.get('/donors', validate('query', adminDonorsQuery), async (c) => {
  return c.json(await monitor.listDonors(c.var.db, c.req.valid('query')));
});

// ── Complaints ──────────────────────────────────────────────────────────────

adminRoutes.get('/complaints', validate('query', adminComplaintsQuery), async (c) => {
  return c.json(await complaints.adminList(c.var.db, c.req.valid('query')));
});

adminRoutes.get('/complaints/:id', async (c) => {
  return c.json(await complaints.adminDetail(c.var.db, idOf(c.req.param('id'), 'Complaint not found.')));
});

adminRoutes.patch('/complaints/:id', validate('json', complaintActionSchema), async (c) => {
  const id = idOf(c.req.param('id'), 'Complaint not found.');
  return c.json(await complaints.adminAct(c.var.db, c.var.auth.sub, id, c.req.valid('json')));
});

// ── Categories ──────────────────────────────────────────────────────────────

adminRoutes.get('/categories', async (c) => c.json({ categories: await categories.tree(c.var.db) }));

adminRoutes.post('/categories', validate('json', createCategorySchema), async (c) => {
  const id = await categories.create(c.var.db, c.var.auth.sub, c.req.valid('json'));
  return c.json({ id, categories: await categories.tree(c.var.db) }, 201);
});

// Registered before "/:id" routes so "reorder" is never read as an id.
adminRoutes.patch('/categories/reorder', validate('json', reorderCategoriesSchema), async (c) => {
  const { parentId, orderedIds } = c.req.valid('json');
  await categories.reorder(c.var.db, c.var.auth.sub, parentId, orderedIds);
  return c.json({ categories: await categories.tree(c.var.db) });
});

adminRoutes.put('/categories/:id', validate('json', updateCategorySchema), async (c) => {
  await categories.update(c.var.db, c.var.auth.sub, intId(c.req.param('id')), c.req.valid('json'));
  return c.json({ categories: await categories.tree(c.var.db) });
});

adminRoutes.patch('/categories/:id/active', validate('json', categoryActiveSchema), async (c) => {
  await categories.setActive(c.var.db, c.var.auth.sub, intId(c.req.param('id')), c.req.valid('json').active);
  return c.json({ categories: await categories.tree(c.var.db) });
});

adminRoutes.delete('/categories/:id', async (c) => {
  await categories.remove(c.var.db, c.var.auth.sub, intId(c.req.param('id')));
  return c.json({ categories: await categories.tree(c.var.db) });
});

// ── KPIs (cached ~60 s) ─────────────────────────────────────────────────────

adminRoutes.get('/kpis', validate('query', kpiQuery), (c) => cachedJson(c, KPI_TTL, () => kpi.kpis(c.var.db, c.req.valid('query'))));

adminRoutes.get('/kpis/timeseries', validate('query', timeseriesQuery), (c) =>
  cachedJson(c, KPI_TTL, () => kpi.timeseries(c.var.db, c.req.valid('query'))),
);

adminRoutes.get('/kpis/breakdowns', validate('query', kpiQuery), (c) => cachedJson(c, KPI_TTL, () => kpi.breakdowns(c.var.db, c.req.valid('query'))));

// ── Reports (CSV, streamed) ─────────────────────────────────────────────────

adminRoutes.get('/reports/donations.csv', validate('query', adminDonationsQuery), (c) =>
  csv(reports.donationsCsv(streamDb(c), c.req.valid('query')), 'donations'),
);

adminRoutes.get('/reports/organizations.csv', validate('query', kpiQuery), (c) =>
  csv(reports.organizationsCsv(streamDb(c), { city: c.req.valid('query').city }), 'organizations'),
);

adminRoutes.get('/reports/kpis.csv', validate('query', kpiQuery), (c) => csv(reports.kpisCsv(streamDb(c), c.req.valid('query')), 'kpis'));
