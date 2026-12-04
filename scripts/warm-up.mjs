#!/usr/bin/env node
/**
 * Wakes the deployed app before a demo or a review: calls /health (which
 * starts Neon's compute if it scaled to zero) until it answers ok, and loads
 * the website once.
 *
 *   node scripts/warm-up.mjs https://donation-reuse-api.<sub>.workers.dev [https://donation-reuse-web.<sub>.workers.dev]
 *
 * Same thing with curl:  curl.exe -s https://donation-reuse-api.<sub>.workers.dev/health
 * Run it a minute before you need the app; Neon sleeps again after 5 idle minutes.
 */
const [api, site] = process.argv.slice(2).map((u) => u?.replace(/\/$/, ''));
if (!api) {
  console.error('Usage: node scripts/warm-up.mjs <apiUrl> [siteUrl]');
  process.exit(2);
}

for (let attempt = 1; attempt <= 6; attempt++) {
  const started = Date.now();
  try {
    const res = await fetch(`${api}/health`, { signal: AbortSignal.timeout(20_000) });
    const body = await res.json().catch(() => ({}));
    const ms = Date.now() - started;
    if (res.ok && body.database?.status === 'ok') {
      console.log(`API ready in ${ms} ms (attempt ${attempt}); database ${body.database.latencyMs} ms; version ${body.version}`);
      break;
    }
    console.log(`Attempt ${attempt}: HTTP ${res.status} after ${ms} ms, retrying…`);
  } catch (err) {
    console.log(`Attempt ${attempt}: ${err.name} after ${Date.now() - started} ms, retrying…`);
  }
  if (attempt === 6) {
    console.error('The API did not become healthy. Check the Worker logs (DEPLOYMENT.md, "Monitoring").');
    process.exitCode = 1;
  }
  await new Promise((r) => setTimeout(r, 2000 * attempt));
}

if (site) {
  const started = Date.now();
  const res = await fetch(site);
  console.log(`Website: HTTP ${res.status} in ${Date.now() - started} ms`);
}
