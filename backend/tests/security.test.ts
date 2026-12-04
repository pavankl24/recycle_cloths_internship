/**
 * Phase 6 security behaviour, through the real HTTP stack:
 * sessions (refresh rotation, reuse detection, logout, password change),
 * login lockout, generic errors, encryption at rest, privacy of NGO and donor
 * data, headers/CORS/body limits, configuration checks, donor export/delete.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadConfig, secretProblem } from '../src/config';
import { app } from '../src/index';
import { decryptField, isEncrypted } from '../src/lib/fieldCrypto';
import * as donorService from '../src/services/donations.service';
import * as ngoService from '../src/services/ngoRequests.service';
import type { Bindings } from '../src/types';
import { Fixture, testCtx, testEnv, tokenFor, type TestDonor, type TestOrg } from './fixtures';

const fx = new Fixture();
const db = fx.db;
const env = { ...testEnv, AUTH_RATE_LIMIT_MAX: '100000', WRITE_RATE_LIMIT_MAX: '100000', PUBLIC_RATE_LIMIT_MAX: '100000' } as Bindings;
const PASSWORD = 'correct horse battery staple';

async function call(method: string, path: string, opts: { token?: string; body?: unknown; headers?: Record<string, string>; env?: Bindings } = {}) {
  const headers: Record<string, string> = { ...opts.headers };
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await app.fetch(
    new Request(`http://local${path}`, { method, headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) }),
    opts.env ?? env,
    testCtx,
  );
  const text = await res.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  return { status: res.status, json, headers: res.headers };
}

/** Registers a real donor through the API and remembers it for cleanup. */
async function registerDonor(label: string) {
  const email = `${label.toLowerCase()}.${fx.run}@example.test`;
  const r = await call('POST', '/auth/register', { body: { role: 'donor', name: `${label} Tester`, email, phone: '+919000022233', password: PASSWORD } });
  expect(r.status).toBe(201);
  fx.userIds.push(r.json.user.id);
  return { email, id: r.json.user.id as string, session: r.json as { token: string; refreshToken: string } };
}

let donor: TestDonor;
let ngo: TestOrg;

beforeAll(async () => {
  donor = await fx.donor('SecDonor');
  ngo = await fx.org('SecNgo');
});
afterAll(() => fx.cleanup());

describe('sessions', () => {
  it('login returns a short-lived access token and a refresh token', async () => {
    const { email } = await registerDonor('Sess1');
    const r = await call('POST', '/auth/login', { body: { email, password: PASSWORD } });
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ token: expect.any(String), refreshToken: expect.any(String), user: { email } });
    const ttl = (Date.parse(r.json.expiresAt) - Date.now()) / 1000;
    expect(ttl).toBeGreaterThan(800);
    expect(ttl).toBeLessThanOrEqual(900);
    // Only a hash of the refresh token is stored.
    const stored = await db.query<{ token_hash: string }>('SELECT token_hash FROM refresh_tokens WHERE user_id = $1', [r.json.user.id]);
    expect(stored.every((s) => s.token_hash !== r.json.refreshToken && /^[0-9a-f]{64}$/.test(s.token_hash))).toBe(true);
  });

  it('refresh rotates; replaying an old token after the grace window ends the whole family', async () => {
    const { session } = await registerDonor('Sess2');
    const first = await call('POST', '/auth/refresh', { body: { refreshToken: session.refreshToken } });
    expect(first.status).toBe(200);
    expect(first.json.refreshToken).not.toBe(session.refreshToken);
    const second = await call('POST', '/auth/refresh', { body: { refreshToken: first.json.refreshToken } });
    expect(second.status).toBe(200);

    // Age the rotation past the 30 s grace window, then replay the first token.
    await db.query(`UPDATE refresh_tokens SET revoked_at = now() - interval '5 minutes' WHERE revoked_at IS NOT NULL`);
    const replay = await call('POST', '/auth/refresh', { body: { refreshToken: session.refreshToken } });
    expect(replay.status).toBe(401);
    expect(replay.json.error.code).toBe('INVALID_REFRESH_TOKEN');
    // The newest token of the family is now dead too.
    const after = await call('POST', '/auth/refresh', { body: { refreshToken: second.json.refreshToken } });
    expect(after.status).toBe(401);
  });

  it('a racing double refresh inside the grace window still leaves one working session', async () => {
    const { session } = await registerDonor('Sess3');
    const a = await call('POST', '/auth/refresh', { body: { refreshToken: session.refreshToken } });
    const b = await call('POST', '/auth/refresh', { body: { refreshToken: session.refreshToken } });
    expect([a.status, b.status]).toEqual([200, 200]);
    // The latest token keeps working (a reload that raced a refresh is not logged out)…
    const next = await call('POST', '/auth/refresh', { body: { refreshToken: b.json.refreshToken } });
    expect(next.status).toBe(200);
    // …while the superseded one is refused (and, being a replay, ends the family).
    expect((await call('POST', '/auth/refresh', { body: { refreshToken: a.json.refreshToken } })).status).toBe(401);
  });

  it('logout revokes the refresh token; unknown tokens still get 204', async () => {
    const { session } = await registerDonor('Sess4');
    expect((await call('POST', '/auth/logout', { body: { refreshToken: session.refreshToken } })).status).toBe(204);
    expect((await call('POST', '/auth/refresh', { body: { refreshToken: session.refreshToken } })).status).toBe(401);
    expect((await call('POST', '/auth/logout', { body: { refreshToken: 'x'.repeat(43) } })).status).toBe(204);
  });

  it('changing the password ends every other session immediately', async () => {
    const { email, session } = await registerDonor('Sess5');
    const other = await call('POST', '/auth/login', { body: { email, password: PASSWORD } });
    const changed = await call('POST', '/users/me/password', {
      token: session.token,
      body: { currentPassword: PASSWORD, newPassword: 'a brand new passphrase' },
    });
    expect(changed.status).toBe(200);
    // Old access tokens (both devices) and old refresh tokens stop working.
    expect((await call('GET', '/users/me', { token: session.token })).json.error.code).toBe('SESSION_REVOKED');
    expect((await call('GET', '/users/me', { token: other.json.token })).status).toBe(401);
    expect((await call('POST', '/auth/refresh', { body: { refreshToken: other.json.refreshToken } })).status).toBe(401);
    // The new session works; the old password does not.
    expect((await call('GET', '/users/me', { token: changed.json.token })).status).toBe(200);
    expect((await call('POST', '/auth/login', { body: { email, password: PASSWORD } })).status).toBe(401);
    expect((await call('POST', '/auth/login', { body: { email, password: 'a brand new passphrase' } })).status).toBe(200);
  });

  it('password change needs the current password, and PUT /users/me refuses password fields', async () => {
    const { session } = await registerDonor('Sess6');
    const wrong = await call('POST', '/users/me/password', { token: session.token, body: { currentPassword: 'nope', newPassword: 'whatever123' } });
    expect(wrong.status).toBe(422);
    expect(wrong.json.error.details[0].field).toBe('currentPassword');
    const legacy = await call('PUT', '/users/me', { token: session.token, body: { currentPassword: PASSWORD, newPassword: 'whatever123' } });
    expect(legacy.status).toBe(422);
  });

  it('demo accounts cannot change their password or be deleted', async () => {
    const { session, id } = await registerDonor('Demo1');
    await db.query('UPDATE users SET demo_account = true WHERE id = $1', [id]);
    const r = await call('POST', '/users/me/password', { token: session.token, body: { currentPassword: PASSWORD, newPassword: 'whatever123' } });
    expect(r.json.error.code).toBe('DEMO_ACCOUNT');
    const d = await call('DELETE', '/donor/account', { token: session.token, body: { password: PASSWORD, confirm: 'DELETE' } });
    expect(d.json.error.code).toBe('DEMO_ACCOUNT');
  });

  it('a suspended account is refused at once, even with a valid token', async () => {
    const { session, id } = await registerDonor('Susp1');
    await db.query(`UPDATE users SET status = 'suspended' WHERE id = $1`, [id]);
    const r = await call('GET', '/donations', { token: session.token });
    expect([r.status, r.json.error.code]).toEqual([403, 'ACCOUNT_SUSPENDED']);
  });

  it('a token signed with another secret, or with alg "none", is rejected', async () => {
    const other = loadConfig({ ...env, JWT_SECRET: 'Zq8#vL2!pR7@xK4$mN9%tB6^wC3&yF1*' } as Bindings);
    const { issueToken } = await import('../src/services/token.service');
    const forged = (await issueToken(other, { id: donor.id, role: 'donor', tokenVersion: 0 })).token;
    expect((await call('GET', '/users/me', { token: forged })).status).toBe(401);
    const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const none = `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: donor.id, role: 'admin', tv: 0, exp: 9999999999 })}.`;
    expect((await call('GET', '/admin/stats', { token: none })).status).toBe(401);
  });
});

describe('login protection', () => {
  it('same error for unknown email and wrong password (no account enumeration)', async () => {
    const { email } = await registerDonor('Enum1');
    const wrongPw = await call('POST', '/auth/login', { body: { email, password: 'not it' } });
    const noUser = await call('POST', '/auth/login', { body: { email: `nobody.${fx.run}@example.test`, password: 'not it' } });
    expect([wrongPw.status, wrongPw.json]).toEqual([noUser.status, noUser.json]);
    expect(wrongPw.json.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('locks sign-in after 5 failures, for real and unknown emails alike, even with the right password', async () => {
    const { email } = await registerDonor('Lock1');
    const ghost = `ghost.${fx.run}@example.test`;
    for (const e of [email, ghost]) {
      for (let i = 0; i < 4; i++) expect((await call('POST', '/auth/login', { body: { email: e, password: 'bad guess' } })).status).toBe(401);
      const fifth = await call('POST', '/auth/login', { body: { email: e, password: 'bad guess' } });
      expect([fifth.status, fifth.json.error.code]).toEqual([429, 'LOGIN_LOCKED']);
    }
    const right = await call('POST', '/auth/login', { body: { email, password: PASSWORD } });
    expect([right.status, right.json.error.code]).toEqual([429, 'LOGIN_LOCKED']);
    // The throttle table never stores the email itself.
    expect((await db.query(`SELECT 1 FROM auth_throttle WHERE key LIKE '%@%'`)).length).toBe(0);
  });

  it('session refreshes are not held to the strict login limit (shared IPs, page reloads)', async () => {
    const { session } = await registerDonor('Refr1');
    const defaults = { ...testEnv } as Bindings; // AUTH 10/min, PUBLIC 120/min
    const ip = { 'CF-Connecting-IP': `198.51.100.${Math.floor(Math.random() * 200)}` };
    let token = session.refreshToken;
    for (let i = 0; i < 12; i++) {
      const r = await call('POST', '/auth/refresh', { env: defaults, headers: ip, body: { refreshToken: token } });
      expect([i, r.status]).toEqual([i, 200]);
      token = r.json.refreshToken;
    }
  });

  it('the per-IP limiter answers 429 with Retry-After', async () => {
    const strict = { ...testEnv, AUTH_RATE_LIMIT_MAX: '2' } as Bindings;
    const ip = { 'CF-Connecting-IP': `203.0.113.${Math.floor(Math.random() * 200)}` };
    const statuses: number[] = [];
    let last: Awaited<ReturnType<typeof call>> | null = null;
    for (let i = 0; i < 3; i++) {
      last = await call('POST', '/auth/login', { env: strict, headers: ip, body: { email: `limiter.${fx.run}@example.test`, password: 'y' } });
      statuses.push(last.status);
    }
    expect(statuses).toEqual([401, 401, 429]);
    expect(last!.json.error.code).toBe('RATE_LIMITED');
    expect(last!.headers.get('Retry-After')).toMatch(/^\d+$/);
  });
});

describe('encryption at rest', () => {
  it('phone numbers and street addresses are stored as AES-GCM ciphertext; city and PIN stay plain', async () => {
    const { session, id } = await registerDonor('Enc1');
    const created = await call('POST', '/addresses', {
      token: session.token,
      body: { label: 'Home', line1: '42, Secret Street', landmark: 'Blue gate', city: 'Mysuru', pincode: '570001', lat: 12.3, lng: 76.6 },
    });
    expect(created.status).toBe(201);
    expect(created.json.address).toMatchObject({ line1: '42, Secret Street', landmark: 'Blue gate', lat: 12.3, lng: 76.6 });
    const raw = (await db.query<{ phone: string }>('SELECT phone FROM users WHERE id = $1', [id]))[0]!;
    expect(isEncrypted(raw.phone)).toBe(true);
    expect(raw.phone).not.toContain('9000022233');
    expect(await decryptField(raw.phone)).toBe('+919000022233');
    const a = (await db.query<Record<string, string>>('SELECT line1, landmark, lat, lng, city, pincode FROM addresses WHERE id = $1', [created.json.address.id]))[0]!;
    for (const col of ['line1', 'landmark', 'lat', 'lng']) expect(isEncrypted(a[col])).toBe(true);
    expect([a.city, a.pincode]).toEqual(['Mysuru', '570001']);
  });

  it('re-saving the same phone keeps it verified; a new number needs verification again', async () => {
    const { session, id } = await registerDonor('Enc2');
    await db.query('UPDATE users SET phone_verified_at = now() WHERE id = $1', [id]);
    expect((await call('PUT', '/users/me', { token: session.token, body: { phone: '+919000022233' } })).json.user.phoneVerified).toBe(true);
    expect((await call('PUT', '/users/me', { token: session.token, body: { phone: '+919000044455' } })).json.user.phoneVerified).toBe(false);
  });
});

describe('privacy', () => {
  it('the public directory never exposes registration number, phone, documents or street address', async () => {
    await db.query(`UPDATE organizations SET registration_no = 'KA/2020/0000001', document_url = 'https://example.test/doc.pdf' WHERE id = $1`, [ngo.orgId]);
    const one = await call('GET', `/organizations/${ngo.orgId}`);
    expect(one.status).toBe(200);
    const text = JSON.stringify(one.json);
    for (const leak of ['registrationNo', 'registration_no', 'contactPhone', 'documentUrl', 'KA/2020', 'line1', 'phone']) expect(text).not.toContain(leak);
    const list = JSON.stringify((await call('GET', '/organizations?pageSize=50')).json);
    expect(list).not.toContain('KA/2020/0000001');
    expect(list).not.toContain('doc.pdf');
  });

  it("an NGO sees the donor's phone and street only after accepting", async () => {
    const id = await fx.draft(donor);
    await donorService.sendRequest(db, donor.id, id, ngo.orgId, 5);
    const token = await tokenFor(db, ngo.userId, 'ngo');
    const before = await call('GET', `/ngo/requests/${id}`, { token });
    expect(before.json.request.contact).toBeNull();
    expect(JSON.stringify(before.json)).not.toContain('Private Lane');
    await ngoService.accept(db, ngo.userId, id, null);
    const after = await call('GET', `/ngo/requests/${id}`, { token });
    expect(after.json.request.contact).toMatchObject({ phone: '+919000011122', address: { line1: '7, Private Lane' } });
  });
});

describe('HTTP hardening', () => {
  it('sets strict security headers on API responses', async () => {
    const r = await call('GET', '/health/live');
    expect(r.headers.get('Content-Security-Policy')).toContain("default-src 'none'");
    expect(r.headers.get('Content-Security-Policy')).toContain("frame-ancestors 'none'");
    expect(r.headers.get('Strict-Transport-Security')).toContain('max-age=63072000');
    expect(r.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(r.headers.get('X-Frame-Options')).toBe('DENY');
    expect(r.headers.get('Referrer-Policy')).toBe('no-referrer');
    expect(r.headers.get('Permissions-Policy')).toContain('camera=()');
  });

  it('CORS only answers listed origins, never "*"', async () => {
    const ok = await call('OPTIONS', '/auth/login', { headers: { Origin: 'http://localhost:5173', 'Access-Control-Request-Method': 'POST' } });
    expect(ok.headers.get('Access-Control-Allow-Origin')).toBe('http://localhost:5173');
    const evil = await call('OPTIONS', '/auth/login', { headers: { Origin: 'https://evil.example', 'Access-Control-Request-Method': 'POST' } });
    expect(evil.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });

  it('rejects bodies over 32 KB with 413 and plain http outside development', async () => {
    const big = await call('POST', '/auth/login', { body: { email: 'a@example.test', password: 'x'.repeat(40_000) } });
    expect([big.status, big.json.error.code]).toEqual([413, 'PAYLOAD_TOO_LARGE']);
    const prod = {
      ...env,
      ENVIRONMENT: 'production',
      CORS_ORIGINS: 'https://app.example.org',
    } as Bindings;
    const r = await call('GET', '/health/live', { env: prod });
    expect([r.status, r.json.error.code]).toEqual([403, 'HTTPS_REQUIRED']);
  });

  it('an unreachable database gives a retryable 503, after retrying the connection', async () => {
    const down = { ...env, DATABASE_URL: 'postgres://nobody@127.0.0.1:1/none' } as Bindings;
    const started = Date.now();
    const r = await call('GET', '/categories', { env: down });
    expect([r.status, r.json.error.code, r.headers.get('Retry-After')]).toEqual([503, 'DATABASE_UNAVAILABLE', '2']);
    expect(Date.now() - started).toBeGreaterThanOrEqual(900); // 250 ms + 750 ms backoff
    const h = await call('GET', '/health', { env: down });
    expect([h.status, h.json.database.status]).toEqual([503, 'unreachable']);
    expect((await call('GET', '/health/live', { env: down })).status).toBe(200);
  });

  it('unknown routes and malformed ids give the standard error shape, never a stack trace', async () => {
    const r = await call('GET', '/donations/not-a-uuid', { token: await tokenFor(db, donor.id, 'donor') });
    expect(r.status).toBe(404);
    expect(Object.keys(r.json.error).sort()).toEqual(['code', 'message']);
  });
});

describe('configuration checks', () => {
  it('weak or placeholder secrets are refused', () => {
    expect(secretProblem(undefined)).toMatch(/missing/);
    expect(secretProblem('short')).toMatch(/32/);
    expect(secretProblem('change-me-to-a-long-random-string-please!!')).toMatch(/placeholder/);
    expect(secretProblem('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')).toMatch(/random/);
    expect(secretProblem('Zq8#vL2!pR7@xK4$mN9%tB6^wC3&yF1*')).toBeNull();
  });

  it('the Worker refuses to start with a "*" origin, http origins in production or a bad key', () => {
    const base = { ...testEnv } as Record<string, unknown>;
    const bad = (patch: Record<string, unknown>) => () => loadConfig({ ...base, ...patch } as unknown as Bindings);
    expect(bad({ CORS_ORIGINS: '*' })).toThrow();
    expect(bad({ ENVIRONMENT: 'production', CORS_ORIGINS: 'http://app.example.org' })).toThrow();
    expect(bad({ ENVIRONMENT: 'production', CORS_ORIGINS: 'https://app.example.org', OTP_DEV_ECHO: 'true' })).toThrow();
    expect(bad({ DATA_ENCRYPTION_KEY: 'too-short' })).toThrow();
    expect(bad({ JWT_SECRET: undefined })).toThrow();
  });
});

describe('donor data rights', () => {
  it('export returns my data as an attachment, decrypted, and nobody else\'s', async () => {
    const token = await tokenFor(db, donor.id, 'donor');
    const r = await call('GET', '/donor/export', { token });
    expect(r.status).toBe(200);
    expect(r.headers.get('Content-Disposition')).toMatch(/^attachment; filename="donate-and-reuse-export-\d{4}-\d{2}-\d{2}\.json"$/);
    expect(r.headers.get('Cache-Control')).toBe('no-store');
    expect(r.json.account).toMatchObject({ id: donor.id, phone: '+919000011122' });
    expect(r.json.addresses[0].line1).toBe('7, Private Lane');
    expect(r.json.donations.length).toBeGreaterThan(0);
    expect(JSON.stringify(r.json)).not.toContain('password');
  });

  it('delete is blocked while a donation is in progress', async () => {
    const { session, id } = await registerDonor('Del1');
    const addr = (await call('POST', '/addresses', { token: session.token, body: { label: 'Home', line1: '9, Gone Road', city: 'Bengaluru', pincode: '560001' } })).json.address;
    const draft = (await call('POST', '/donations', { token: session.token, body: { items: [{ categoryId: await fx.categoryId('Men'), quantity: 1, condition: 'good' }], pickupAddressId: addr.id } })).json.donation;
    await donorService.sendRequest(db, id, draft.id, ngo.orgId, 5);
    const r = await call('DELETE', '/donor/account', { token: session.token, body: { password: PASSWORD, confirm: 'DELETE' } });
    expect([r.status, r.json.error.code]).toEqual([409, 'ACTIVE_DONATIONS']);
  });

  it('delete anonymizes the account, keeps finished donations and ends every session', async () => {
    const { session, id, email } = await registerDonor('Del2');
    const addr = (await call('POST', '/addresses', { token: session.token, body: { label: 'Home', line1: '10, Gone Road', landmark: 'Red door', city: 'Bengaluru', pincode: '560001' } })).json.address;
    const items = [{ categoryId: await fx.categoryId('Men'), quantity: 1, condition: 'good' }];
    const kept = (await call('POST', '/donations', { token: session.token, body: { items, pickupAddressId: addr.id, preferredNote: 'Call me on 98xxxx' } })).json.donation;
    await donorService.sendRequest(db, id, kept.id, ngo.orgId, 5);
    await donorService.cancel(db, id, kept.id, null);
    const draft = (await call('POST', '/donations', { token: session.token, body: { items, pickupAddressId: addr.id } })).json.donation;

    expect((await call('DELETE', '/donor/account', { token: session.token, body: { password: 'wrong', confirm: 'DELETE' } })).status).toBe(422);
    expect((await call('DELETE', '/donor/account', { token: session.token, body: { password: PASSWORD, confirm: 'delete' } })).status).toBe(422);
    expect((await call('DELETE', '/donor/account', { token: session.token, body: { password: PASSWORD, confirm: 'DELETE' } })).status).toBe(204);

    const u = (await db.query<Record<string, unknown>>('SELECT name, email, phone, status, deleted_at, password_hash FROM users WHERE id = $1', [id]))[0]!;
    expect(u).toMatchObject({ name: 'Deleted donor', phone: null, status: 'deleted', password_hash: 'deleted' });
    expect(u.email).not.toBe(email);
    expect(u.deleted_at).not.toBeNull();
    // Finished donation kept (for impact figures), personal note gone; draft deleted.
    expect((await db.query<{ preferred_note: string | null }>('SELECT preferred_note FROM donations WHERE id = $1', [kept.id]))[0]).toEqual({ preferred_note: null });
    expect((await db.query('SELECT 1 FROM donations WHERE id = $1', [draft.id])).length).toBe(0);
    const a = (await db.query<{ line1: string; landmark: string | null; city: string }>('SELECT line1, landmark, city FROM addresses WHERE id = $1', [addr.id]))[0]!;
    expect([await decryptField(a.line1), a.landmark, a.city]).toEqual(['[removed]', null, 'Bengaluru']);
    // Signed out everywhere; cannot sign in again; email can be reused.
    expect((await call('GET', '/users/me', { token: session.token })).status).toBe(401);
    expect((await call('POST', '/auth/refresh', { body: { refreshToken: session.refreshToken } })).status).toBe(401);
    expect((await call('POST', '/auth/login', { body: { email, password: PASSWORD } })).status).toBe(401);
    await registerDonor('Del2');
  });
});
