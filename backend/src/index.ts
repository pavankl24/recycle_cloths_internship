import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import { secureHeaders } from 'hono/secure-headers';
import { withConfig, withDb } from './middleware/context';
import { notFound, onError } from './middleware/errorHandler';
import { authRoutes } from './routes/auth';
import { dashboardRoutes } from './routes/dashboards';
import { healthRoutes } from './routes/health';
import { usersRoutes } from './routes/users';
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
    exposeHeaders: ['Retry-After', 'RateLimit-Limit', 'RateLimit-Remaining', 'RateLimit-Reset'],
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

app.onError(onError);
app.notFound(notFound);

export default app;
