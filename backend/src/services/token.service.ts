import { sign } from 'hono/jwt';
import type { AppConfig } from '../config';
import type { Db } from '../db/client';
import { AppError } from '../lib/errors';
import type { AuthClaims, Role } from '../types';

/**
 * Sessions = a short-lived access token + a rotating refresh token.
 *
 *  - Access token: HS256 JWT, 15 minutes by default (ACCESS_TOKEN_TTL_SECONDS).
 *    Carries `tv` = users.token_version; requireAuth rejects it once the
 *    version changes (password change, account deletion).
 *  - Refresh token: 32 random bytes (base64url), only its SHA-256 is stored.
 *    Every use rotates it (old one revoked, new one issued in the same family).
 *    Presenting an already-rotated token = probable theft → the whole family
 *    is revoked, except within a short grace window that covers a page reload
 *    racing a refresh (the unused replacement is revoked and a new one issued).
 */

export interface IssuedToken {
  token: string;
  expiresAt: string; // ISO time, handy for clients
}

export interface IssuedSession extends IssuedToken {
  refreshToken: string;
  refreshExpiresAt: string;
}

const REUSE_GRACE_SECONDS = 30;

export async function issueToken(
  config: AppConfig,
  user: { id: string; role: Role; tokenVersion?: number },
): Promise<IssuedToken> {
  const iat = Math.floor(Date.now() / 1000);
  const claims: AuthClaims = { sub: user.id, role: user.role, tv: user.tokenVersion ?? 0, iat, exp: iat + config.accessTokenTtlSeconds };
  const token = await sign({ ...claims }, config.jwtSecret, 'HS256');
  return { token, expiresAt: new Date(claims.exp * 1000).toISOString() };
}

function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function sha256Hex(text: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  return [...d].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function insertRefresh(db: Db, config: AppConfig, userId: string, familyId: string | null) {
  const raw = randomToken();
  const row = (
    await db.query<{ id: string; expires_at: Date }>(
      `INSERT INTO refresh_tokens (user_id, family_id, token_hash, expires_at)
       VALUES ($1, COALESCE($2::uuid, gen_random_uuid()), $3, now() + make_interval(secs => $4))
       RETURNING id, expires_at`,
      [userId, familyId, await sha256Hex(raw), config.refreshTokenTtlSeconds],
    )
  )[0]!;
  return { id: row.id, raw, expiresAt: row.expires_at };
}

/** New login: access token + a refresh token in a new family. */
export async function issueSession(
  db: Db,
  config: AppConfig,
  user: { id: string; role: Role; tokenVersion: number },
): Promise<IssuedSession> {
  const access = await issueToken(config, user);
  const refresh = await insertRefresh(db, config, user.id, null);
  // Housekeeping: drop this user's long-expired tokens (keeps the table small).
  await db.query(`DELETE FROM refresh_tokens WHERE user_id = $1 AND expires_at < now() - interval '1 day'`, [user.id]);
  return { ...access, refreshToken: refresh.raw, refreshExpiresAt: refresh.expiresAt.toISOString() };
}

const invalid = () => new AppError(401, 'INVALID_REFRESH_TOKEN', 'Your session has ended. Please log in again.');

/** Exchanges a refresh token for a new session (rotation + reuse detection). */
export async function rotateSession(db: Db, config: AppConfig, rawToken: string): Promise<IssuedSession & { userId: string }> {
  const hash = await sha256Hex(rawToken);
  const result = await db.transaction(async (tx) => {
    const t = (
      await tx.query<{
        id: string;
        user_id: string;
        family_id: string;
        expired: boolean;
        revoked_at: Date | null;
        replaced_by: string | null;
        in_grace: boolean;
        role: Role;
        status: string;
        token_version: number;
      }>(
        `SELECT t.id, t.user_id, t.family_id, t.expires_at <= now() AS expired, t.revoked_at, t.replaced_by,
                (t.revoked_at > now() - make_interval(secs => $2)) AS in_grace,
                u.role, u.status, u.token_version
           FROM refresh_tokens t JOIN users u ON u.id = t.user_id
          WHERE t.token_hash = $1
          FOR UPDATE OF t`,
        [hash, REUSE_GRACE_SECONDS],
      )
    )[0];
    if (!t) return { error: invalid() };

    if (t.revoked_at) {
      // Rotated moments ago and the replacement never used: a reload raced the refresh.
      const replacement = t.replaced_by
        ? (await tx.query<{ revoked_at: Date | null }>('SELECT revoked_at FROM refresh_tokens WHERE id = $1 FOR UPDATE', [t.replaced_by]))[0]
        : undefined;
      if (t.in_grace && replacement && !replacement.revoked_at) {
        await tx.query('UPDATE refresh_tokens SET revoked_at = now() WHERE id = $1', [t.replaced_by]);
      } else {
        // Reuse of a rotated token: assume theft, end every session in this family.
        await tx.query('UPDATE refresh_tokens SET revoked_at = COALESCE(revoked_at, now()) WHERE family_id = $1', [t.family_id]);
        return { error: invalid() };
      }
    }
    if (t.expired || t.status !== 'active') return { error: invalid() };

    const next = await insertRefresh(tx, config, t.user_id, t.family_id);
    await tx.query('UPDATE refresh_tokens SET revoked_at = COALESCE(revoked_at, now()), replaced_by = $2 WHERE id = $1', [t.id, next.id]);
    const access = await issueToken(config, { id: t.user_id, role: t.role, tokenVersion: t.token_version });
    return { session: { ...access, refreshToken: next.raw, refreshExpiresAt: next.expiresAt.toISOString(), userId: t.user_id } };
  });
  // Thrown after COMMIT so a family revocation is not rolled back.
  if ('error' in result) throw result.error;
  return result.session;
}

/** Logout: ends the family the token belongs to. Unknown tokens are ignored. */
export async function revokeFamily(db: Db, rawToken: string): Promise<void> {
  await db.query(
    `UPDATE refresh_tokens SET revoked_at = COALESCE(revoked_at, now())
      WHERE family_id = (SELECT family_id FROM refresh_tokens WHERE token_hash = $1)`,
    [await sha256Hex(rawToken)],
  );
}

/** Ends every session of a user: bumps token_version and revokes all refresh tokens. */
export async function revokeAllSessions(db: Db, userId: string): Promise<number> {
  const v = (await db.query<{ token_version: number }>('UPDATE users SET token_version = token_version + 1 WHERE id = $1 RETURNING token_version', [userId]))[0];
  await db.query('UPDATE refresh_tokens SET revoked_at = COALESCE(revoked_at, now()) WHERE user_id = $1', [userId]);
  return v?.token_version ?? 0;
}
