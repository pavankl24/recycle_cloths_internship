#!/usr/bin/env node
/**
 * Secret scan for the repository: tracked files AND every commit in history.
 *
 *   node scripts/check-secrets.mjs          # exit 1 if anything is found
 *
 * Looks for env files that are tracked, private keys, database URLs with a
 * password, Cloudflare/GitHub/Twilio/AWS-style tokens and assignments of
 * known secret variables to real-looking values. Placeholders such as
 * "<your-secret>", "change-me", "REPLACE_WITH_..." and "postgres:postgres@localhost"
 * are allowed. Matches are printed with the value masked.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 });

const RULES = [
  { name: 'private key', re: /-----BEGIN (?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----/ },
  { name: 'database URL with password', re: /postgres(?:ql)?:\/\/[^:\s'"`/]+:([^@\s'"`]+)@([^/\s'"`]+)/ },
  { name: 'GitHub token', re: /\b(?:ghp|gho|ghs|ghu|github_pat)_[A-Za-z0-9_]{20,}/ },
  { name: 'AWS access key', re: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: 'Twilio account SID', re: /\bAC[0-9a-f]{32}\b/ },
  { name: 'Slack token', re: /\bxox[baprs]-[A-Za-z0-9-]{10,}/ },
  {
    name: 'secret assignment',
    re: /\b(JWT_SECRET|DATA_ENCRYPTION_KEY(?:_PREVIOUS)?|ADMIN_PASSWORD|DEMO_PASSWORD|DEMO_ADMIN_PASSWORD|TWILIO_AUTH_TOKEN|CLOUDFLARE_API_TOKEN)\s*[=:]\s*["']?([^\s"'`,;]{12,})/,
  },
];

const ALLOWED_VALUE = /^(?:<.*>|\$\{?\w+\}?|\$\{\{.*|process\.env|change-?me|replace|example|your-|xxx|\.\.\.|secrets\.|env\.|e\.|c\.env|ctx)/i;
const ALLOWED_DB = /^(postgres|password|pass|pw|\*+|<[^>]+>|\$\{?\w+\}?|user|secret)$/i;
const LOCAL_HOST = /^(localhost|127\.0\.0\.1)(:\d+)?$/;

function check(line) {
  const hits = [];
  for (const { name, re } of RULES) {
    const m = re.exec(line);
    if (!m) continue;
    if (name === 'database URL with password' && (ALLOWED_DB.test(m[1]) || LOCAL_HOST.test(m[2]))) continue;
    // Code, not a value: schema definitions like `JWT_SECRET: z.string(...)`.
    if (name === 'secret assignment' && (ALLOWED_VALUE.test(m[2]) || /[(){}]/.test(m[2]) || m[2].startsWith('z.') || /^[A-Z][a-z]+-[A-Z][A-Za-z]+$/.test(m[2]))) continue;
    hits.push(name);
  }
  return hits;
}

// Proves the rules still fire: node scripts/check-secrets.mjs --self-test
if (process.argv.includes('--self-test')) {
  const fake = 'Qw9' + 'xT2vLp8sZr4' + 'Nk7HcY1mBd';
  const must = [
    `JWT_SECRET=${fake}`,
    `DATABASE_URL=postgresql://app:${fake}@ep-cool-1.ap-southeast-1.aws.neon.tech/app`,
    `-----BEGIN ${'PRIVATE'} KEY-----`,
    `token: ghp_${fake}${fake}`,
  ];
  const mustNot = [
    'JWT_SECRET=<generate: openssl rand -base64 48>',
    'DATABASE_URL=postgres://postgres:postgres@localhost:5432/donation_reuse',
    "JWT_SECRET: z.string({ error: 'JWT_SECRET is missing' })",
    'CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}',
    "$env:DATA_ENCRYPTION_KEY = Read-SecretValue 'prompt text'", // a PowerShell command, not a value
  ];
  const bad = [...must.filter((l) => !check(l).length), ...mustNot.filter((l) => check(l).length)];
  console.log(bad.length ? `Self-test FAILED for:\n  ${bad.join('\n  ')}` : 'Self-test passed.');
  process.exit(bad.length ? 1 : 0);
}

const mask = (line) => line.trim().slice(0, 200).replace(/([=:]\s*["']?)([^\s"'`]{4})[^\s"'`]{4,}/g, '$1$2••••');

/**
 * Reviewed exceptions: scripts/secret-scan-allow.txt lists a fingerprint (first 16 hex
 * chars of SHA-256 of the trimmed line) per line, with a comment saying why it
 * is not a secret. A fingerprint covers exactly that line text, nothing else.
 */
const fingerprint = (line) => createHash('sha256').update(line.trim()).digest('hex').slice(0, 16);
const allowed = new Set(
  existsSync('scripts/secret-scan-allow.txt')
    ? readFileSync('scripts/secret-scan-allow.txt', 'utf8')
        .split('\n')
        .map((l) => l.replace(/#.*/, '').trim())
        .filter(Boolean)
    : [],
);

let findings = 0;
let allowedHits = 0;
const report = (where, line, hits) => {
  const fp = fingerprint(line);
  if (allowed.has(fp)) {
    allowedHits++;
    return;
  }
  findings++;
  console.log(`  ${where}: ${hits.join(', ')} [fingerprint ${fp}]\n      ${mask(line)}`);
};

// 1. Env files must never be tracked (examples are fine).
const tracked = git('ls-files').split('\n').filter(Boolean);
const envFiles = tracked.filter((f) => /(^|\/)\.(env|dev\.vars)(\..+)?$/.test(f) && !f.endsWith('.example'));
console.log(`Tracked files: ${tracked.length}`);
for (const f of envFiles) {
  findings++;
  console.log(`  ${f}: environment file is tracked by git`);
}

// 2. Current tree.
for (const f of tracked) {
  if (/\.(png|jpe?g|webp|gif|ico|woff2?|pdf|lock)$/i.test(f) || f.endsWith('package-lock.json')) continue;
  let text;
  try {
    text = git('show', `HEAD:${f}`);
  } catch {
    continue; // new, not yet committed
  }
  text.split('\n').forEach((line, i) => {
    const hits = check(line);
    if (hits.length) report(`${f}:${i + 1}`, line, hits);
  });
}

// 3. Every commit: added lines only.
const log = git('log', '--all', '-p', '--no-color', '--unified=0', '--format=commit %H');
let commit = '';
let file = '';
let commits = 0;
for (const line of log.split('\n')) {
  if (line.startsWith('commit ')) {
    commit = line.slice(7, 15);
    commits++;
  } else if (line.startsWith('+++ ')) file = line.slice(6);
  else if (line.startsWith('+') && !/\.(png|jpe?g|webp|woff2?|pdf)$/i.test(file) && !file.endsWith('package-lock.json')) {
    const hits = check(line.slice(1));
    if (hits.length) report(`${commit} ${file}`, line.slice(1), hits);
  }
}
console.log(`Commits scanned: ${commits}`);
if (allowedHits) console.log(`Allowed by scripts/secret-scan-allow.txt (reviewed): ${allowedHits} match(es).`);

if (findings) {
  console.log(`\n${findings} possible secret(s) found. Rotate anything real, then remove it from history.`);
  process.exit(1);
}
console.log('No secrets found in the working tree or git history.');
