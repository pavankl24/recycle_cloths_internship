import { Client, type QueryResultRow } from 'pg';

/**
 * Thin wrapper around one `pg` Client per request.
 *
 * Cloudflare's guidance for Hyperdrive is "create a new client per request":
 * Hyperdrive keeps the real pool to Neon, so connecting is cheap. Locally the
 * same code connects straight to Postgres. The connection is opened lazily, so
 * routes that never touch the DB (e.g. CORS preflight) pay nothing.
 */
export interface Db {
  query<T extends QueryResultRow = QueryResultRow>(text: string, params?: unknown[]): Promise<T[]>;
  /** Runs fn inside BEGIN/COMMIT, rolling back if it throws. */
  transaction<T>(fn: (db: Db) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

export function createDb(connectionString: string): Db {
  let client: Client | null = null;
  let connecting: Promise<Client> | null = null;

  const getClient = (): Promise<Client> => {
    if (client) return Promise.resolve(client);
    connecting ??= (async () => {
      const c = new Client({ connectionString, connectionTimeoutMillis: 5000 });
      await c.connect();
      client = c;
      return c;
    })();
    return connecting;
  };

  const db: Db = {
    async query<T extends QueryResultRow>(text: string, params: unknown[] = []) {
      const c = await getClient();
      const result = await c.query<T>(text, params);
      return result.rows;
    },
    async transaction(fn) {
      await db.query('BEGIN');
      try {
        const out = await fn(db);
        await db.query('COMMIT');
        return out;
      } catch (err) {
        await db.query('ROLLBACK').catch(() => undefined);
        throw err;
      }
    },
    async close() {
      if (!connecting) return;
      try {
        const c = await connecting;
        await c.end();
      } catch {
        // Connection never opened or already closed — nothing to clean up.
      }
    },
  };
  return db;
}

/** Postgres error code helper (e.g. '23505' = unique_violation). */
export function pgErrorCode(err: unknown): string | undefined {
  return typeof err === 'object' && err !== null && 'code' in err ? String(err.code) : undefined;
}
