import type { Context } from 'hono';
import type { AppEnv } from '../types';

/**
 * Caches a JSON response for `ttlSeconds` with the Workers Cache API
 * (caches.default). The key is the full request URL, so different filters
 * are cached separately. Only use on routes already guarded by requireRole:
 * the cached copy never leaves the Worker (clients get `private, no-store`).
 * Where the Cache API is unavailable (e.g. tests), it just runs `fn`.
 */
export async function cachedJson<T>(c: Context<AppEnv>, ttlSeconds: number, fn: () => Promise<T>): Promise<Response> {
  const cache = (globalThis as unknown as { caches?: { default?: Cache } }).caches?.default;
  const key = new Request(`${new URL(c.req.url).toString()}`, { method: 'GET' });
  if (cache) {
    const hit = await cache.match(key);
    if (hit) {
      const body = await hit.text();
      return new Response(body, { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store', 'X-Cache': 'HIT' } });
    }
  }
  const data = await fn();
  const body = JSON.stringify(data);
  if (cache) {
    const put = cache.put(key, new Response(body, { headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${ttlSeconds}` } }));
    c.executionCtx.waitUntil(put.catch(() => undefined));
  }
  return new Response(body, { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store', 'X-Cache': 'MISS' } });
}
