import { sign } from 'hono/jwt';
import type { AppConfig } from '../config';
import type { AuthClaims, Role } from '../types';

export interface IssuedToken {
  token: string;
  expiresAt: string; // ISO time, handy for clients
}

export async function issueToken(config: AppConfig, user: { id: string; role: Role }): Promise<IssuedToken> {
  const iat = Math.floor(Date.now() / 1000);
  const claims: AuthClaims = { sub: user.id, role: user.role, iat, exp: iat + config.jwtTtlSeconds };
  const token = await sign({ ...claims }, config.jwtSecret, 'HS256');
  return { token, expiresAt: new Date(claims.exp * 1000).toISOString() };
}
