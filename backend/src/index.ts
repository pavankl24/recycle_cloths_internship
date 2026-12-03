import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import { secureHeaders } from 'hono/secure-headers';
import { withConfig, withDb } from './middleware/context';
import { notFound, onError } from './middleware/errorHandler';
import { addressRoutes } from './routes/addresses';
import { adminRoutes } from './routes/admin';
import { authRoutes } from './routes/auth';
import { complaintRoutes } from './routes/complaints';
import { dashboardRoutes } from './routes/dashboards';
import { donationRoutes } from './routes/donations';
import { donorRoutes } from './routes/donor';
import { healthRoutes } from './routes/health';
import { ngoRoutes } from './routes/ngo';
import { notificationRoutes } from './routes/notifications';
import { organizationRoutes } from './routes/organizations';
import { publicRoutes } from './routes/public';
import { usersRoutes } from './routes/users';
import { runScheduled } from './scheduled';
import type { AppEnv } from './types';

const app = new Hono<AppEnv>();

app.use('*', withConfig);
app.use('*', secureHeaders());
app.use(
  '*',
  cors({
    // Only origins listed in CORS_ORIGINS get CORS headers.
    origin: (origin, c) => (c.var.config.corsOrigins.includes(origin) ? origin : null),
    allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization'],
    exposeHeaders: ['Retry-After', 'RateLimit-Limit', 'RateLimit-Remaining', 'RateLimit-Reset', 'Content-Disposition'],
    maxAge: 600,
  }),
);
// Phase 1 accepts only small JSON bodies; this also caps work per request.
app.use('*', bodyLimit({ maxSize: 32 * 1024 }));
app.use('*', withDb);

app.route('/health', healthRoutes);
app.route('/auth', authRoutes);
app.route('/users', usersRoutes);
app.route('/dashboards', dashboardRoutes); // role-guarded placeholders
// Phase 2
app.route('/donor', donorRoutes);
app.route('/addresses', addressRoutes);
app.route('/organizations', organizationRoutes);
app.route('/admin', adminRoutes);
app.route('/notifications', notificationRoutes);
// Phase 3
app.route('/donations', donationRoutes);
app.route('/ngo', ngoRoutes);
// Phase 5
app.route('/complaints', complaintRoutes);
app.route('/', publicRoutes); // /categories, /stats/public

app.onError(onError);
app.notFound(notFound);

export default {
  fetch: app.fetch,
  // Cron Trigger (wrangler.jsonc "triggers"): expires overdue donation requests.
  scheduled: runScheduled,
} satisfies ExportedHandler<AppEnv['Bindings']>;
