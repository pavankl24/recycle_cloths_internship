import type { AppConfig } from './config';
import type { Db } from './db/client';

/** Worker bindings: wrangler `vars`, secrets, .env (local) and Hyperdrive (prod). */
export interface Bindings {
  /** Present in production; points at Neon through Hyperdrive's pool. */
  HYPERDRIVE?: Hyperdrive;
  /** Used when HYPERDRIVE is absent (local development). */
  DATABASE_URL?: string;
  /** development | preview | production (stricter checks outside development). */
  ENVIRONMENT?: string;
  JWT_SECRET?: string;
  /** 32 random bytes, base64: AES-GCM key for phone/address fields. */
  DATA_ENCRYPTION_KEY?: string;
  /** Previous key, only while rotating keys. */
  DATA_ENCRYPTION_KEY_PREVIOUS?: string;
  CORS_ORIGINS?: string;
  PBKDF2_ITERATIONS?: string;
  ACCESS_TOKEN_TTL_SECONDS?: string;
  REFRESH_TOKEN_TTL_SECONDS?: string;
  PUBLIC_RATE_LIMIT_MAX?: string;
  PUBLIC_RATE_LIMIT_WINDOW_SECONDS?: string;
  LOGIN_MAX_FAILURES?: string;
  LOGIN_LOCK_MINUTES?: string;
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
  /** Set at deploy time (git SHA) for /health and logs. */
  APP_VERSION?: string;
}

export type Role = 'donor' | 'ngo' | 'admin';

/** Claims we put in (and trust from) a verified JWT. */
export interface AuthClaims {
  sub: string; // user id
  role: Role;
  /** users.token_version when the token was issued; a mismatch means "logged out everywhere". */
  tv: number;
  exp: number;
  iat: number;
}

export interface Variables {
  config: AppConfig;
  db: Db;
  auth: AuthClaims;
}

export type AppEnv = { Bindings: Bindings; Variables: Variables };
