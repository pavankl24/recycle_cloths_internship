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
    connecting ??= connectWithRetry(connectionString).then((c) => (client = c));
    // A failed attempt must not poison later calls on the same Db.
    connecting.catch(() => {
      connecting = null;
    });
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

/**
 * Neon scales the free compute to zero after 5 minutes idle; the first
 * connection afterwards can fail or time out while it wakes up (usually a few
 * hundred ms). Only the CONNECT step is retried, never a query, so nothing
 * can run twice. Backoff: 250 ms, then 750 ms (3 attempts, ~10 s worst case
 * with the 3 s connect timeout).
 */
const RETRY_DELAYS_MS = [250, 750];

export function isTransientConnectError(err: unknown): boolean {
  const code = pgErrorCode(err);
  // 57P01-03: admin shutdown / crash shutdown / cannot connect now; 53300: too many connections;
  // 08xxx: connection exceptions. Plus socket-level errors and timeouts.
  if (code && (code.startsWith('08') || ['57P01', '57P02', '57P03', '53300', 'ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'EPIPE'].includes(code))) return true;
  const msg = err instanceof Error ? err.message.toLowerCase() : '';
  return /timeout|timed out|terminated|econnreset|econnrefused|connection (refused|closed|ended)|socket|starting up|compute/.test(msg);
}

export async function connectWithRetry(connectionString: string, delays = RETRY_DELAYS_MS): Promise<Client> {
  for (let attempt = 0; ; attempt++) {
    const c = new Client({ connectionString, connectionTimeoutMillis: 3000 });
    try {
      await c.connect();
      return c;
    } catch (err) {
      await c.end().catch(() => undefined);
      const delay = delays[attempt];
      if (delay === undefined || !isTransientConnectError(err)) throw err;
      await new Promise((r) => setTimeout(r, delay));
    }
  }
}

/** Postgres error code helper (e.g. '23505' = unique_violation). */
export function pgErrorCode(err: unknown): string | undefined {
  return typeof err === 'object' && err !== null && 'code' in err ? String(err.code) : undefined;
}
