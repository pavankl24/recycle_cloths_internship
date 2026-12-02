import type { ContentfulStatusCode } from 'hono/utils/http-status';

/**
 * Every error response has the same shape:
 *   { "error": { "code": "SOME_CODE", "message": "Human readable", "details"?: [...] } }
 * Throw AppError anywhere; the global onError handler serialises it.
 */
export interface ErrorBody {
  error: { code: string; message: string; details?: unknown };
}

export class AppError extends Error {
  constructor(
    public readonly status: ContentfulStatusCode,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }

  toBody(): ErrorBody {
    return {
      error: {
        code: this.code,
        message: this.message,
        ...(this.details !== undefined ? { details: this.details } : {}),
      },
    };
  }
}

/**
 * Status conventions:
 *   400 malformed request (bad JSON)      401 not logged in / bad token
 *   403 logged in but wrong role          404 missing, or not yours (no leak)
 *   409 conflicts with current state      422 well-formed but invalid fields
 */
export const errors = {
  validation: (details: unknown) =>
    new AppError(422, 'VALIDATION_ERROR', 'Some fields are missing or invalid.', details),
  /** Single-field validation failure, same shape as zod failures. */
  field: (field: string, message: string) =>
    new AppError(422, 'VALIDATION_ERROR', 'Some fields are missing or invalid.', [{ field, message }]),
  unauthorized: (message = 'Please log in to continue.') =>
    new AppError(401, 'UNAUTHORIZED', message),
  tokenExpired: () => new AppError(401, 'TOKEN_EXPIRED', 'Your session has expired. Please log in again.'),
  forbidden: (message = 'You do not have permission to do this.') =>
    new AppError(403, 'FORBIDDEN', message),
  notFound: (message = 'Not found.') => new AppError(404, 'NOT_FOUND', message),
  conflict: (message: string, code = 'CONFLICT') => new AppError(409, code, message),
  rateLimited: (retryAfter: number) =>
    new AppError(429, 'RATE_LIMITED', `Too many attempts. Please try again in ${retryAfter} seconds.`),
};
