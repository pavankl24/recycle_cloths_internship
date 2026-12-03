import { z } from 'zod';
import { AppError } from './lib/errors';
import { MAX_ITERATIONS, MIN_ITERATIONS } from './lib/password';
import type { SmsConfig } from './lib/sms';
import type { Bindings } from './types';

/** Env vars arrive as strings; coerce and validate them once per isolate. */
const configSchema = z.object({
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  CORS_ORIGINS: z.string().default('http://localhost:5173'),
  PBKDF2_ITERATIONS: z.coerce.number().int().min(MIN_ITERATIONS).max(MAX_ITERATIONS).default(50_000),
  JWT_TTL_SECONDS: z.coerce.number().int().min(300).max(7 * 24 * 3600).default(8 * 3600),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(10),
  AUTH_RATE_LIMIT_WINDOW_SECONDS: z.coerce.number().int().min(1).default(60),
  WRITE_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(60),
  WRITE_RATE_LIMIT_WINDOW_SECONDS: z.coerce.number().int().min(1).default(60),
  SMS_PROVIDER: z.enum(['console', 'twilio']).default('console'),
  TWILIO_ACCOUNT_SID: z.string().optional(),
  TWILIO_AUTH_TOKEN: z.string().optional(),
  TWILIO_FROM: z.string().optional(),
  OTP_DEV_ECHO: z.enum(['true', 'false']).default('false'),
  REQUEST_EXPIRY_DAYS: z.coerce.number().int().min(1).max(30).default(5),
  EMAIL_NOTIFICATIONS: z.enum(['true', 'false']).default('false'),
});

export interface AppConfig {
  jwtSecret: string;
  corsOrigins: string[];
  pbkdf2Iterations: number;
  jwtTtlSeconds: number;
  authRateLimit: { max: number; windowSeconds: number };
  /** Per-user limit on POST/PUT/PATCH/DELETE outside /auth. */
  writeRateLimit: { max: number; windowSeconds: number };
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
    writeRateLimit: { max: e.WRITE_RATE_LIMIT_MAX, windowSeconds: e.WRITE_RATE_LIMIT_WINDOW_SECONDS },
    sms:
      e.SMS_PROVIDER === 'twilio' && e.TWILIO_ACCOUNT_SID && e.TWILIO_AUTH_TOKEN && e.TWILIO_FROM
        ? { provider: 'twilio', twilio: { accountSid: e.TWILIO_ACCOUNT_SID, authToken: e.TWILIO_AUTH_TOKEN, from: e.TWILIO_FROM } }
        : { provider: e.SMS_PROVIDER === 'twilio' ? 'twilio' : 'console' },
    otpDevEcho: e.SMS_PROVIDER === 'console' && e.OTP_DEV_ECHO === 'true',
    requestExpiryDays: e.REQUEST_EXPIRY_DAYS,
    emailNotifications: e.EMAIL_NOTIFICATIONS === 'true',
  };
  cache.set(env, config);
  return config;
}
