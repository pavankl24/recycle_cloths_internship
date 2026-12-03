import { z } from 'zod';
import { AppError } from './lib/errors';
import { parseKey } from './lib/fieldCrypto';
import { MAX_ITERATIONS, MIN_ITERATIONS } from './lib/password';
import type { SmsConfig } from './lib/sms';
import type { Bindings } from './types';

/**
 * Env vars arrive as strings; they are coerced and validated once per isolate.
 * Any problem (missing or weak JWT_SECRET, bad encryption key, a "*" CORS
 * origin…) makes EVERY request fail with 500 CONFIG_ERROR and logs which
 * setting is wrong: the Worker refuses to run insecurely rather than
 * starting with a default.
 */

/** Placeholder fragments from .env.example and common test values. */
const WEAK_SECRET_MARKERS = ['change-me', 'changeme', 'secret', 'password', 'example', '0123456789', 'abcdef'];

export function secretProblem(s: string | undefined): string | null {
  if (!s) return 'is missing';
  if (s.length < 32) return 'must be at least 32 characters';
  const lower = s.toLowerCase();
  if (WEAK_SECRET_MARKERS.some((m) => lower.includes(m))) return 'looks like a placeholder; generate a random value';
  if (new Set(s).size < 12) return 'is not random enough (too few distinct characters)';
  return null;
}

const ORIGIN_RE = /^https?:\/\/[a-z0-9.-]+(:\d{1,5})?$/i;

const configSchema = z
  .object({
    ENVIRONMENT: z.enum(['development', 'preview', 'production']).default('development'),
    // trim(): a value piped into `wrangler secret put` may carry a trailing newline.
    JWT_SECRET: z.string({ error: 'JWT_SECRET is missing' }).trim().superRefine((s, ctx) => {
      const p = secretProblem(s);
      if (p) ctx.addIssue({ code: 'custom', message: `JWT_SECRET ${p}` });
    }),
    DATA_ENCRYPTION_KEY: z.string({ error: 'DATA_ENCRYPTION_KEY is missing' }).superRefine((s, ctx) => {
      try {
        parseKey(s);
      } catch (e) {
        ctx.addIssue({ code: 'custom', message: (e as Error).message });
      }
    }),
    DATA_ENCRYPTION_KEY_PREVIOUS: z.string().optional(),
    CORS_ORIGINS: z.string().default('http://localhost:5173'),
    // 20,000 measured at ~7 ms in workerd: fits the Workers Free 10 ms CPU limit (see SECURITY.md).
    PBKDF2_ITERATIONS: z.coerce.number().int().min(MIN_ITERATIONS).max(MAX_ITERATIONS).default(20_000),
    ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(900),
    REFRESH_TOKEN_TTL_SECONDS: z.coerce.number().int().min(900).max(30 * 24 * 3600).default(24 * 3600),
    AUTH_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(10),
    AUTH_RATE_LIMIT_WINDOW_SECONDS: z.coerce.number().int().min(1).default(60),
    WRITE_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(60),
    WRITE_RATE_LIMIT_WINDOW_SECONDS: z.coerce.number().int().min(1).default(60),
    PUBLIC_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(120),
    PUBLIC_RATE_LIMIT_WINDOW_SECONDS: z.coerce.number().int().min(1).default(60),
    LOGIN_MAX_FAILURES: z.coerce.number().int().min(3).max(50).default(5),
    LOGIN_LOCK_MINUTES: z.coerce.number().int().min(1).max(24 * 60).default(15),
    SMS_PROVIDER: z.enum(['console', 'twilio']).default('console'),
    TWILIO_ACCOUNT_SID: z.string().optional(),
    TWILIO_AUTH_TOKEN: z.string().optional(),
    TWILIO_FROM: z.string().optional(),
    OTP_DEV_ECHO: z.enum(['true', 'false']).default('false'),
    REQUEST_EXPIRY_DAYS: z.coerce.number().int().min(1).max(30).default(5),
    EMAIL_NOTIFICATIONS: z.enum(['true', 'false']).default('false'),
  })
  .superRefine((e, ctx) => {
    const origins = e.CORS_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean);
    if (!origins.length) ctx.addIssue({ code: 'custom', path: ['CORS_ORIGINS'], message: 'CORS_ORIGINS needs at least one origin' });
    for (const o of origins) {
      if (o.includes('*') || !ORIGIN_RE.test(o)) {
        ctx.addIssue({ code: 'custom', path: ['CORS_ORIGINS'], message: `"${o}" is not an exact origin (no "*", no path)` });
      } else if (e.ENVIRONMENT !== 'development' && !o.startsWith('https://')) {
        ctx.addIssue({ code: 'custom', path: ['CORS_ORIGINS'], message: `"${o}" must use https outside development` });
      }
    }
    if (e.ENVIRONMENT !== 'development' && e.OTP_DEV_ECHO === 'true') {
      ctx.addIssue({ code: 'custom', path: ['OTP_DEV_ECHO'], message: 'OTP_DEV_ECHO must be false outside development' });
    }
  });

export interface AppConfig {
  environment: 'development' | 'preview' | 'production';
  jwtSecret: string;
  dataKey: string;
  dataKeyPrevious: string | null;
  corsOrigins: string[];
  pbkdf2Iterations: number;
  accessTokenTtlSeconds: number;
  refreshTokenTtlSeconds: number;
  authRateLimit: { max: number; windowSeconds: number };
  /** Per-user limit on POST/PUT/PATCH/DELETE outside /auth. */
  writeRateLimit: { max: number; windowSeconds: number };
  /** Per-IP limit on the public, unauthenticated list routes. */
  publicRateLimit: { max: number; windowSeconds: number };
  loginLockout: { maxFailures: number; lockMinutes: number };
  sms: SmsConfig;
  /**
   * Local development only: return the OTP in the API response so it can be
   * shown on screen. Forced off unless the SMS provider is "console".
   */
  otpDevEcho: boolean;
  /** Days an NGO has to accept or reject a donation request before it expires. */
  requestExpiryDays: number;
  /** Feature flag for the (stubbed) email notification channel. */
  emailNotifications: boolean;
}

// The env object is stable for the life of an isolate, so cache per object.
const cache = new WeakMap<Bindings, AppConfig>();

export function loadConfig(env: Bindings): AppConfig {
  const cached = cache.get(env);
  if (cached) return cached;

  const parsed = configSchema.safeParse(env);
  if (!parsed.success) {
    // Log WHICH settings are wrong (messages never contain the secret values).
    console.error('Invalid configuration:', parsed.error.issues.map((i) => i.message).join('; '));
    throw new AppError(500, 'CONFIG_ERROR', 'The server is not configured correctly.');
  }
  const e = parsed.data;
  const config: AppConfig = {
    environment: e.ENVIRONMENT,
    jwtSecret: e.JWT_SECRET,
    dataKey: e.DATA_ENCRYPTION_KEY,
    dataKeyPrevious: e.DATA_ENCRYPTION_KEY_PREVIOUS || null,
    corsOrigins: e.CORS_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean),
    pbkdf2Iterations: e.PBKDF2_ITERATIONS,
    accessTokenTtlSeconds: e.ACCESS_TOKEN_TTL_SECONDS,
    refreshTokenTtlSeconds: e.REFRESH_TOKEN_TTL_SECONDS,
    authRateLimit: { max: e.AUTH_RATE_LIMIT_MAX, windowSeconds: e.AUTH_RATE_LIMIT_WINDOW_SECONDS },
    writeRateLimit: { max: e.WRITE_RATE_LIMIT_MAX, windowSeconds: e.WRITE_RATE_LIMIT_WINDOW_SECONDS },
    publicRateLimit: { max: e.PUBLIC_RATE_LIMIT_MAX, windowSeconds: e.PUBLIC_RATE_LIMIT_WINDOW_SECONDS },
    loginLockout: { maxFailures: e.LOGIN_MAX_FAILURES, lockMinutes: e.LOGIN_LOCK_MINUTES },
    sms:
      e.SMS_PROVIDER === 'twilio' && e.TWILIO_ACCOUNT_SID && e.TWILIO_AUTH_TOKEN && e.TWILIO_FROM
        ? { provider: 'twilio', twilio: { accountSid: e.TWILIO_ACCOUNT_SID, authToken: e.TWILIO_AUTH_TOKEN, from: e.TWILIO_FROM } }
        : { provider: e.SMS_PROVIDER === 'twilio' ? 'twilio' : 'console', logMessages: e.ENVIRONMENT === 'development' },
    otpDevEcho: e.SMS_PROVIDER === 'console' && e.OTP_DEV_ECHO === 'true',
    requestExpiryDays: e.REQUEST_EXPIRY_DAYS,
    emailNotifications: e.EMAIL_NOTIFICATIONS === 'true',
  };
  cache.set(env, config);
  return config;
}
