/**
 * PII-free error logging.
 *
 * Postgres errors can carry the offending values in `message`/`detail`
 * (e.g. `Key (email)=(someone@x.com) already exists`), and arbitrary errors
 * may echo request data. So only a fixed shape is logged:
 *   - database errors: SQLSTATE code, constraint, table, routine;
 *   - other errors: name and the first line of the message, truncated.
 * Never pass request bodies, tokens, passwords, phone numbers or addresses here.
 */
export function describeError(err: unknown): Record<string, string | undefined> {
  if (typeof err === 'object' && err !== null) {
    const e = err as { name?: unknown; message?: unknown; code?: unknown; constraint?: unknown; table?: unknown; routine?: unknown };
    if (typeof e.code === 'string' && /^[0-9A-Z]{5}$/.test(e.code)) {
      return {
        kind: 'database',
        code: e.code,
        constraint: typeof e.constraint === 'string' ? e.constraint : undefined,
        table: typeof e.table === 'string' ? e.table : undefined,
        routine: typeof e.routine === 'string' ? e.routine : undefined,
      };
    }
    return {
      kind: 'error',
      name: typeof e.name === 'string' ? e.name : 'Error',
      code: typeof e.code === 'string' ? e.code.slice(0, 40) : undefined,
      message: typeof e.message === 'string' ? e.message.split('\n')[0]!.slice(0, 160) : undefined,
    };
  }
  return { kind: 'unknown', type: typeof err };
}

/** One JSON log line (Workers Logs indexes JSON fields). */
export function logError(event: string, err: unknown, extra: Record<string, string | number | boolean | null> = {}): void {
  console.error(JSON.stringify({ level: 'error', event, ...extra, error: describeError(err) }));
}

export function logInfo(event: string, data: Record<string, string | number | boolean | null> = {}): void {
  console.log(JSON.stringify({ level: 'info', event, ...data }));
}
