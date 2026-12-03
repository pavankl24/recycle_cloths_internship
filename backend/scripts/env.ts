import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

let loaded = false;
let explicitTarget = false;

/**
 * Loads backend/.env (same file wrangler dev uses) into process.env, but ONLY
 * when DATABASE_URL is not already set in the shell. Setting DATABASE_URL
 * yourself means "this other database" (e.g. production): then local values
 * such as ADMIN_PASSWORD or DEMO_PASSWORD must never be picked up by accident,
 * so every other setting has to be given explicitly too.
 */
export function loadEnv(): void {
  if (loaded) return;
  loaded = true;
  if (process.env.DATABASE_URL) {
    explicitTarget = true;
    console.log('DATABASE_URL is set in the environment: backend/.env is NOT read.');
    return;
  }
  const envPath = fileURLToPath(new URL('../.env', import.meta.url));
  if (existsSync(envPath)) process.loadEnvFile(envPath);
}

export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    console.error(
      explicitTarget
        ? `Missing ${name}. Set it in this terminal's environment (backend/.env is not read when DATABASE_URL is set).`
        : `Missing ${name}. Copy backend/.env.example to backend/.env and fill it in.`,
    );
    process.exit(1);
  }
  return value;
}

export async function connect(): Promise<pg.Client> {
  loadEnv();
  const client = new pg.Client({ connectionString: requireEnv('DATABASE_URL') });
  await client.connect();
  return client;
}

/**
 * Scripts that write phone numbers or street addresses must encrypt them
 * exactly like the API does (same DATA_ENCRYPTION_KEY, see SECURITY.md).
 */
export async function initFieldCrypto(): Promise<void> {
  loadEnv();
  const { configureFieldCrypto } = await import('../src/lib/fieldCrypto');
  await configureFieldCrypto(requireEnv('DATA_ENCRYPTION_KEY'), process.env.DATA_ENCRYPTION_KEY_PREVIOUS || null);
}
