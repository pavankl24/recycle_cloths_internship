import type { ErrorHandler, NotFoundHandler } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { AppError, type ErrorBody } from '../lib/errors';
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
  console.error('Unhandled error', err);
  return c.json<ErrorBody>(
    { error: { code: 'INTERNAL_ERROR', message: 'Something went wrong. Please try again.' } },
    500,
  );
};

export const notFound: NotFoundHandler<AppEnv> = (c) =>
  c.json<ErrorBody>({ error: { code: 'NOT_FOUND', message: `No route for ${c.req.method} ${c.req.path}` } }, 404);
