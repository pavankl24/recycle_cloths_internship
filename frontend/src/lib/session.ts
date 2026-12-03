/**
 * Where the session lives in the browser (SECURITY.md "Token storage").
 *
 * - Access token (15 min JWT): in memory only. It is never written to any
 *   storage, so it is gone on reload and cannot be read from storage by
 *   anything else on the page.
 * - Refresh token (opaque, rotated on every use): sessionStorage. It is scoped
 *   to this tab and cleared when the tab closes, which suits shared family
 *   phones and cyber cafés better than localStorage.
 *
 * Why not an httpOnly cookie? The API and the site are on different sites
 * (two *.workers.dev subdomains, and workers.dev is on the Public Suffix
 * List), so it would be a third-party cookie that many browsers block. With a
 * custom domain serving both, a SameSite=Strict cookie becomes possible; see
 * SECURITY.md. React escapes all rendered text and the CSP forbids inline and
 * third-party scripts, which is what keeps sessionStorage out of reach.
 */
const REFRESH_KEY = 'dr.refresh';
const LEGACY_KEY = 'dr.session'; // Phase 1-5 stored an 8 h access token here.

export interface SessionTokens {
  token: string;
  expiresAt: string; // ISO
  refreshToken: string;
  refreshExpiresAt: string; // ISO
}

let access: { token: string; expiresAt: number } | null = null;

export function setSession(s: SessionTokens): void {
  access = { token: s.token, expiresAt: Date.parse(s.expiresAt) };
  try {
    sessionStorage.setItem(REFRESH_KEY, JSON.stringify({ refreshToken: s.refreshToken, refreshExpiresAt: Date.parse(s.refreshExpiresAt) }));
  } catch {
    /* storage disabled (private mode): the session simply ends with the page */
  }
}

/** The access token if it is valid for at least `marginMs` more. */
export function accessToken(marginMs = 30_000): string | null {
  return access && access.expiresAt - marginMs > Date.now() ? access.token : null;
}

export function refreshToken(): string | null {
  try {
    sessionStorage.removeItem(LEGACY_KEY);
    const raw = sessionStorage.getItem(REFRESH_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as { refreshToken?: unknown; refreshExpiresAt?: unknown };
    if (typeof s.refreshToken !== 'string' || typeof s.refreshExpiresAt !== 'number' || s.refreshExpiresAt <= Date.now()) {
      sessionStorage.removeItem(REFRESH_KEY);
      return null;
    }
    return s.refreshToken;
  } catch {
    return null;
  }
}

export const hasSession = () => accessToken(0) !== null || refreshToken() !== null;

export function clearSession(): void {
  access = null;
  try {
    sessionStorage.removeItem(REFRESH_KEY);
    sessionStorage.removeItem(LEGACY_KEY);
  } catch {
    /* ignore */
  }
}
