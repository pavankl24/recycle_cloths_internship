import type { ErrorHandler, NotFoundHandler } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { isTransientConnectError } from '../db/client';
import { AppError, type ErrorBody } from '../lib/errors';
import { logError } from '../lib/log';
import type { AppEnv } from '../types';

/** Converts anything thrown into the standard { error: { code, message } } JSON. */
export const onError: ErrorHandler<AppEnv> = (err, c) => {
  if (err instanceof AppError) {
    return c.json(err.toBody(), err.status);
  }
  if (err instanceof HTTPException) {
    // Raised by Hono itself, e.g. malformed JSON body or body too large.
    const code = err.status === 413 ? 'PAYLOAD_TOO_LARGE' : 'BAD_REQUEST';
    return c.json<ErrorBody>({ error: { code, message: err.message || 'Bad request.' } }, err.status);
  }
  // The database is waking up (Neon scale-to-zero) or unreachable even after
  // the connect retries: tell the client to retry shortly instead of a 500.
  if (isTransientConnectError(err)) {
    logError('database_unavailable', err, { method: c.req.method, route: c.req.routePath });
    c.header('Retry-After', '2');
    return c.json<ErrorBody>(
      { error: { code: 'DATABASE_UNAVAILABLE', message: 'The service is starting up. Please try again in a few seconds.' } },
      503,
    );
  }
  // Method + route pattern only: no query string, body or headers (PII-free).
  logError('unhandled_error', err, { method: c.req.method, route: c.req.routePath });
  return c.json<ErrorBody>(
    { error: { code: 'INTERNAL_ERROR', message: 'Something went wrong. Please try again.' } },
    500,
  );
};

export const notFound: NotFoundHandler<AppEnv> = (c) =>
  c.json<ErrorBody>({ error: { code: 'NOT_FOUND', message: `No route for ${c.req.method} ${c.req.path}` } }, 404);
