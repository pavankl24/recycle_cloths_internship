import { Hono } from 'hono';
import { requireRole } from '../middleware/auth';
import type { AppEnv, Role } from '../types';

/**
 * Placeholder per-role dashboard endpoints. They exist in Phase 1 so the
 * frontend dashboards and the role guard are exercised end to end; real
 * content (donations, verification queues, …) arrives in later phases.
 */
export const dashboardRoutes = new Hono<AppEnv>();

const placeholder = (role: Role, message: string) =>
  dashboardRoutes.get(`/${role}`, requireRole(role), (c) =>
    c.json({ role, message, comingSoon: true }),
  );

placeholder('donor', 'Your donations will appear here.');
placeholder('ngo', 'Donation requests for your organization will appear here.');
placeholder('admin', 'Verification queues and platform activity will appear here.');
