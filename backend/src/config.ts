import { z } from 'zod';
import { AppError } from './lib/errors';
import { MAX_ITERATIONS, MIN_ITERATIONS } from './lib/password';
import type { Bindings } from './types';

/** Env vars arrive as strings; coerce and validate them once per isolate. */
const configSchema = z.object({
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  CORS_ORIGINS: z.string().default('http://localhost:5173'),
  PBKDF2_ITERATIONS: z.coerce.number().int().min(MIN_ITERATIONS).max(MAX_ITERATIONS).default(50_000),
  JWT_TTL_SECONDS: z.coerce.number().int().min(300).max(7 * 24 * 3600).default(8 * 3600),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(10),
  AUTH_RATE_LIMIT_WINDOW_SECONDS: z.coerce.number().int().min(1).default(60),
});

export interface AppConfig {
  jwtSecret: string;
  corsOrigins: string[];
  pbkdf2Iterations: number;
  jwtTtlSeconds: number;
  authRateLimit: { max: number; windowSeconds: number };
}

// The env object is stable for the life of an isolate, so cache per object.
const cache = new WeakMap<Bindings, AppConfig>();

export function loadConfig(env: Bindings): AppConfig {
  const cached = cache.get(env);
  if (cached) return cached;

  const parsed = configSchema.safeParse(env);
  if (!parsed.success) {
    // Log the specifics server-side; never echo config problems to clients.
    console.error('Invalid configuration', z.flattenError(parsed.error).fieldErrors);
    throw new AppError(500, 'CONFIG_ERROR', 'The server is not configured correctly.');
  }
  const e = parsed.data;
  const config: AppConfig = {
    jwtSecret: e.JWT_SECRET,
    corsOrigins: e.CORS_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean),
    pbkdf2Iterations: e.PBKDF2_ITERATIONS,
    jwtTtlSeconds: e.JWT_TTL_SECONDS,
    authRateLimit: { max: e.AUTH_RATE_LIMIT_MAX, windowSeconds: e.AUTH_RATE_LIMIT_WINDOW_SECONDS },
  };
  cache.set(env, config);
  return config;
}
