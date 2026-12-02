import { Hono } from 'hono';
import { uuidParamOrNotFound, validate } from '../lib/validate';
import { requireRole } from '../middleware/auth';
import { limitWrites } from '../middleware/rateLimit';
import { organizationSchema, publicListQuery } from '../schemas/organizations';
import * as service from '../services/organizations.service';
import type { AppEnv } from '../types';

/**
 * /organizations
 *   Public:   GET /, GET /:id          (verified, non-suspended, safe fields only)
 *   NGO only: POST /, GET /me, PUT /me (the caller's own organization)
 * "/me" routes are registered before "/:id" so "me" is never read as an id.
 */
export const organizationRoutes = new Hono<AppEnv>();

const ngoOnly = [requireRole('ngo'), limitWrites('organizations')] as const;

organizationRoutes.post('/', ...ngoOnly, validate('json', organizationSchema), async (c) => {
  const organization = await service.create(c.var.db, c.var.auth.sub, c.req.valid('json'));
  return c.json({ organization }, 201);
});

organizationRoutes.get('/me', ...ngoOnly, async (c) => {
  return c.json({ organization: await service.getMine(c.var.db, c.var.auth.sub) });
});

organizationRoutes.put('/me', ...ngoOnly, validate('json', organizationSchema), async (c) => {
  return c.json(await service.updateMine(c.var.db, c.var.auth.sub, c.req.valid('json')));
});

organizationRoutes.get('/', validate('query', publicListQuery), async (c) => {
  // Public and cacheable for a short time at the edge / in the browser.
  c.header('Cache-Control', 'public, max-age=60');
  return c.json(await service.listPublic(c.var.db, c.req.valid('query')));
});

organizationRoutes.get('/:id', async (c) => {
  const id = uuidParamOrNotFound(c.req.param('id'), 'Organization not found.');
  c.header('Cache-Control', 'public, max-age=60');
  return c.json({ organization: await service.getPublic(c.var.db, id) });
});
