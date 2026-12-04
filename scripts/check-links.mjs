#!/usr/bin/env node
/**
 * Checks the links in docs/SUBMISSION_LINKS.md:
 *   - every item has a URL, and it uses https://;
 *   - it answers HTTP 200 for an anonymous visitor (no cookies, no login);
 *   - it does not end up on a sign-in page (Google, GitHub, Microsoft…), a
 *     private YouTube video or an unshared Google Drive file.
 *
 *   npm run check:links            # exit 1 if any link fails
 *
 * Only the URLs you wrote in that file are requested; nothing else is sent.
 */
import { readFileSync } from 'node:fs';

const FILE = 'docs/SUBMISSION_LINKS.md';
const rows = readFileSync(FILE, 'utf8')
  .split(/\r?\n/)
  .map((l) => l.match(/^\|\s*([^|]+?)\s*\|\s*([^|]*?)\s*\|$/))
  .filter((m) => m && m[1] !== 'Item' && !/^-+$/.test(m[1]))
  .map((m) => ({ item: m[1], url: m[2] }));

const LOGIN_HOSTS = /(^|\.)(accounts\.google\.com|login\.microsoftonline\.com|login\.live\.com)$/;
const LOGIN_PATHS = /\/(login|signin|sign_in|ServiceLogin)\b/i;
const PRIVATE_MARKERS = [
  /This video is private/i,
  /Video unavailable/i,
  /"status":"LOGIN_REQUIRED"/,
  /"playabilityStatus":\{"status":"(ERROR|UNPLAYABLE)"/,
  /You need access/i, // Google Drive: not shared
  /Request access/i,
];

async function check({ item, url }) {
  if (!url) return { item, ok: false, why: 'missing' };
  let u;
  try {
    u = new URL(url);
  } catch {
    return { item, ok: false, why: 'not a valid URL' };
  }
  if (u.protocol !== 'https:') return { item, ok: false, why: 'must start with https://' };
  let res;
  try {
    res = await fetch(u, {
      redirect: 'follow',
      headers: { 'User-Agent': 'Mozilla/5.0 (submission link check)', Accept: 'text/html,application/pdf,*/*' },
      signal: AbortSignal.timeout(30_000),
    });
  } catch (err) {
    return { item, ok: false, why: `could not connect (${err.cause?.code ?? err.name})` };
  }
  const final = new URL(res.url);
  if (LOGIN_HOSTS.test(final.hostname) || (final.hostname !== u.hostname && LOGIN_PATHS.test(final.pathname))) {
    return { item, ok: false, why: `redirects to a sign-in page (${final.hostname}): make it viewable by anyone with the link` };
  }
  if (res.status !== 200) {
    const hint = u.hostname === 'github.com' && res.status === 404 ? ' (a private repository looks like 404 to visitors)' : '';
    return { item, ok: false, why: `HTTP ${res.status}${hint}` };
  }
  const type = res.headers.get('content-type') ?? '';
  if (type.includes('text/html')) {
    const html = (await res.text()).slice(0, 2_000_000);
    const marker = PRIVATE_MARKERS.find((re) => re.test(html));
    if (marker && /youtube\.com|youtu\.be|drive\.google\.com|docs\.google\.com/.test(final.hostname)) {
      return { item, ok: false, why: 'the page says the video/file is private or needs access' };
    }
  } else {
    await res.body?.cancel();
  }
  return { item, ok: true, why: `200 ${type.split(';')[0] || ''}`.trim() };
}

const results = [];
for (const row of rows) results.push(await check(row));
for (const r of results) console.log(`${r.ok ? '✔' : '✘'} ${r.item}: ${r.why}`);
console.log(
  '\nReminder: Google Drive files must be shared as "Anyone with the link → Viewer", YouTube videos must be Unlisted or Public (not Private), and the GitHub repository must be public. Check once in a private browser window too.',
);
if (results.some((r) => !r.ok)) process.exitCode = 1;
