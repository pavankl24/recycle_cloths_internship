import { accessToken, clearSession, refreshToken, setSession, type SessionTokens } from './session';

/**
 * Small fetch wrapper for the backend.
 * - Adds the in-memory access token, renewing it with the refresh token when
 *   it is missing or expired (one shared refresh at a time).
 * - Turns the backend's { error: { code, message, details } } into ApiError.
 * - Calls the registered unauthorized handler when the session is dead.
 */
const BASE_URL = (import.meta.env.VITE_API_URL ?? 'http://localhost:8787').replace(/\/$/, '');

export interface FieldError {
  field: string;
  message: string;
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
  }

  /** Field-level validation messages keyed by field path, e.g. "organization.city". */
  get fieldErrors(): Record<string, string> {
    if (!Array.isArray(this.details)) return {};
    const out: Record<string, string> = {};
    for (const d of this.details as FieldError[]) {
      if (d && typeof d.field === 'string' && !(d.field in out)) out[d.field] = d.message;
    }
    return out;
  }
}

let onUnauthorized: (code: string) => void = () => {};

/** Wired up once by AuthProvider: called when the session cannot be renewed. */
export function configureApi(opts: { onUnauthorized: (code: string) => void }) {
  onUnauthorized = opts.onUnauthorized;
}

const NETWORK = () => new ApiError(0, 'NETWORK_ERROR', 'Cannot reach the server. Check your internet connection and try again.');

async function toApiError(res: Response, fallback = 'Something went wrong. Please try again.'): Promise<ApiError> {
  const data = (await res.json().catch(() => null)) as { error?: { code?: string; message?: string; details?: unknown } } | null;
  const err = data?.error;
  return new ApiError(res.status, err?.code ?? 'UNKNOWN_ERROR', err?.message ?? fallback, err?.details);
}

let refreshing: Promise<string | null> | null = null;

/**
 * Exchanges the stored refresh token for a new access token. Single-flight:
 * parallel callers share one request, because each refresh token works once
 * (a second use would look like token theft and end the session).
 * Resolves to null when there is no session to renew.
 */
export function refreshAccessToken(): Promise<string | null> {
  refreshing ??= (async () => {
    const refresh = refreshToken();
    if (!refresh) return null;
    let res: Response;
    try {
      res = await fetch(`${BASE_URL}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: refresh }),
      });
    } catch {
      throw NETWORK();
    }
    if (!res.ok) {
      const err = await toApiError(res);
      if (res.status === 401) {
        clearSession();
        return null;
      }
      throw err;
    }
    const tokens = (await res.json()) as SessionTokens;
    setSession(tokens);
    return tokens.token;
  })().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

/** A usable access token, refreshing first when it is missing or about to expire. */
async function currentToken(): Promise<string | null> {
  return accessToken() ?? (refreshToken() ? refreshAccessToken() : null);
}

// ── Slow-request signal (cold starts) ───────────────────────────────────────
// After a quiet period the free database is asleep and the first requests take
// a few seconds. <WakeUpNotice> shows a friendly message while any request has
// been pending longer than SLOW_MS.
const SLOW_MS = 2500;
let slowCount = 0;
const slowListeners = new Set<() => void>();
const setSlow = (delta: number) => {
  slowCount += delta;
  slowListeners.forEach((l) => l());
};
export const slowRequests = {
  subscribe(listener: () => void) {
    slowListeners.add(listener);
    return () => slowListeners.delete(listener);
  },
  count: () => slowCount,
};

async function send(path: string, init: { method?: string; body?: unknown }, token: string | null): Promise<Response> {
  let slow = false;
  const timer = setTimeout(() => {
    slow = true;
    setSlow(1);
  }, SLOW_MS);
  try {
    return await fetch(`${BASE_URL}${path}`, {
      method: init.method ?? 'GET',
      headers: {
        ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw NETWORK();
  } finally {
    clearTimeout(timer);
    if (slow) setSlow(-1);
  }
}

/** Neon may be waking up (scale to zero): retry idempotent reads once on 503. */
const COLD_START_RETRY_MS = 1500;

export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const isAuthCall = path.startsWith('/auth/');
  let token = isAuthCall ? null : await currentToken();
  let res = await send(path, init, token);

  // Access token expired between our check and the server's: renew once, retry once.
  if (res.status === 401 && token) {
    const err = await toApiError(res.clone());
    if (err.code === 'TOKEN_EXPIRED') {
      token = await refreshAccessToken();
      if (token) res = await send(path, init, token);
    }
  }
  if (res.status === 503 && (init.method ?? 'GET') === 'GET') {
    await new Promise((r) => setTimeout(r, COLD_START_RETRY_MS));
    res = await send(path, init, token);
  }

  if (!res.ok) {
    const apiError = await toApiError(res);
    // Only an authenticated call failing with 401 means our session is dead
    // (a wrong password on /auth/login is also 401 but has no token).
    if (res.status === 401 && token) {
      clearSession();
      onUnauthorized(apiError.code);
    }
    throw apiError;
  }
  if (res.status === 204) return undefined as T;
  return (await res.json().catch(() => null)) as T;
}

/** Authenticated file download (e.g. CSV exports): fetches with the token and saves the file. */
export async function apiDownload(path: string, fallbackName: string): Promise<void> {
  const token = await currentToken();
  let res: Response;
  try {
    res = await fetch(`${BASE_URL}${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  } catch {
    throw NETWORK();
  }
  if (!res.ok) throw await toApiError(res, 'Download failed.');
  const name = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') ?? '')?.[1] ?? fallbackName;
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
