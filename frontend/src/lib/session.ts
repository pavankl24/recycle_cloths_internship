/**
 * Token storage.
 *
 * Why sessionStorage (not localStorage, not a cookie)?
 * - The API lives on a different site (*.workers.dev vs *.pages.dev), so an
 *   httpOnly cookie would be a third-party cookie that many browsers block.
 * - sessionStorage is scoped to one tab and cleared when it closes, which
 *   suits shared family phones / cyber cafés better than localStorage.
 * - The token is short-lived (8h by default) and we log out the moment it
 *   expires. React escapes all rendered text, so there is no HTML injection
 *   path to read it; never use dangerouslySetInnerHTML with user data.
 */
const KEY = 'dr.session';

export interface StoredSession {
  token: string;
  expiresAt: number; // epoch ms
}

export function saveSession(token: string): StoredSession | null {
  const expiresAt = tokenExpiry(token);
  if (!expiresAt || expiresAt <= Date.now()) return null;
  const session = { token, expiresAt };
  sessionStorage.setItem(KEY, JSON.stringify(session));
  return session;
}

export function loadSession(): StoredSession | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as StoredSession;
    if (typeof s.token !== 'string' || typeof s.expiresAt !== 'number' || s.expiresAt <= Date.now()) {
      clearSession();
      return null;
    }
    return s;
  } catch {
    clearSession();
    return null;
  }
}

export function clearSession(): void {
  sessionStorage.removeItem(KEY);
}

/**
 * Reads the `exp` claim (seconds) from a JWT. This is only for scheduling the
 * client-side logout; the server still verifies the signature on every call.
 */
function tokenExpiry(token: string): number | null {
  try {
    const payload = token.split('.')[1];
    if (!payload) return null;
    const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
    const exp = (JSON.parse(json) as { exp?: unknown }).exp;
    return typeof exp === 'number' ? exp * 1000 : null;
  } catch {
    return null;
  }
}
