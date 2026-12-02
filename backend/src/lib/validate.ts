import { zValidator } from '@hono/zod-validator';
import type { ValidationTargets } from 'hono';
import type { z } from 'zod';
import { errors } from './errors';

/**
 * zod validator that throws our standard VALIDATION_ERROR instead of
 * returning zod's raw error object. Details are [{ field, message }].
 */
export const validate = <T extends z.ZodType, Target extends keyof ValidationTargets>(
  target: Target,
  schema: T,
) =>
  zValidator(target, schema, (result) => {
    if (!result.success) {
      throw errors.validation(
        result.error.issues.map((issue) => ({
          field: issue.path.join('.') || '(body)',
          message: issue.message,
        })),
      );
    }
  });

/**
 * Reads the ":id" route param and requires a UUID. Anything else is reported
 * as 404 (the resource cannot exist), never as a validation error.
 */
export function uuidParamOrNotFound(id: string | undefined, what = 'Not found.'): string {
  if (!id || !UUID_RE.test(id)) throw errors.notFound(what);
  return id.toLowerCase();
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Escapes % and _ so user search text is matched literally inside ILIKE. */
export const likePattern = (text: string) => `%${text.replace(/[\\%_]/g, (m) => '\\' + m)}%`;
