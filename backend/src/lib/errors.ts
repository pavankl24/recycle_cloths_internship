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

export const errors = {
  validation: (details: unknown) =>
    new AppError(400, 'VALIDATION_ERROR', 'Some fields are missing or invalid.', details),
  unauthorized: (message = 'Please log in to continue.') =>
    new AppError(401, 'UNAUTHORIZED', message),
  tokenExpired: () => new AppError(401, 'TOKEN_EXPIRED', 'Your session has expired. Please log in again.'),
  forbidden: (message = 'You do not have permission to do this.') =>
    new AppError(403, 'FORBIDDEN', message),
  notFound: (message = 'Not found.') => new AppError(404, 'NOT_FOUND', message),
  conflict: (message: string) => new AppError(409, 'CONFLICT', message),
  rateLimited: (retryAfter: number) =>
    new AppError(429, 'RATE_LIMITED', `Too many attempts. Please try again in ${retryAfter} seconds.`),
};
