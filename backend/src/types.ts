import type { AppConfig } from './config';
import type { Db } from './db/client';

/** Worker bindings: wrangler `vars`, secrets, .env (local) and Hyperdrive (prod). */
export interface Bindings {
  /** Present in production; points at Neon through Hyperdrive's pool. */
  HYPERDRIVE?: Hyperdrive;
  /** Used when HYPERDRIVE is absent (local development). */
  DATABASE_URL?: string;
  JWT_SECRET?: string;
  CORS_ORIGINS?: string;
  PBKDF2_ITERATIONS?: string;
  JWT_TTL_SECONDS?: string;
  AUTH_RATE_LIMIT_MAX?: string;
  AUTH_RATE_LIMIT_WINDOW_SECONDS?: string;
  WRITE_RATE_LIMIT_MAX?: string;
  WRITE_RATE_LIMIT_WINDOW_SECONDS?: string;
  SMS_PROVIDER?: string;
  TWILIO_ACCOUNT_SID?: string;
  TWILIO_AUTH_TOKEN?: string;
  TWILIO_FROM?: string;
  OTP_DEV_ECHO?: string;
  REQUEST_EXPIRY_DAYS?: string;
  EMAIL_NOTIFICATIONS?: string;
}

export type Role = 'donor' | 'ngo' | 'admin';

/** Claims we put in (and trust from) a verified JWT. */
export interface AuthClaims {
  sub: string; // user id
  role: Role;
  exp: number;
  iat: number;
}

export interface Variables {
  config: AppConfig;
  db: Db;
  auth: AuthClaims;
}

export type AppEnv = { Bindings: Bindings; Variables: Variables };
