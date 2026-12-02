import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

/** Loads backend/.env (same file wrangler dev uses) into process.env. */
export function loadEnv(): void {
  const envPath = fileURLToPath(new URL('../.env', import.meta.url));
  if (existsSync(envPath)) process.loadEnvFile(envPath);
}

export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    console.error(`Missing ${name}. Copy backend/.env.example to backend/.env and fill it in.`);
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
