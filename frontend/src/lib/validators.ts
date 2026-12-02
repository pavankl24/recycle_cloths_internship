/**
 * Client-side checks that mirror the backend zod rules, for instant inline
 * feedback. The server stays the source of truth and re-validates everything.
 * Each returns an error message, or undefined when valid.
 */
type Check = (v: string) => string | undefined;

const strip = (v: string) => v.replace(/[\s\-().]/g, '');

export const required =
  (message: string): Check =>
  (v) =>
    v.trim() ? undefined : message;

export const indianMobile: Check = (v) =>
  /^(?:\+91|91|0)?[6-9]\d{9}$/.test(strip(v)) ? undefined : 'Enter a valid 10-digit Indian mobile number starting with 6, 7, 8 or 9.';

export const pincode: Check = (v) => (/^[1-9][0-9]{5}$/.test(v.trim()) ? undefined : 'Enter a valid 6-digit PIN code.');

export const city: Check = (v) => {
  const t = v.trim();
  if (t.length < 2) return 'City is required.';
  return /^[\p{L} .'-]+$/u.test(t) ? undefined : 'City can contain letters, spaces, dots and hyphens only.';
};

export const darpanId: Check = (v) =>
  /^[A-Z]{2}\/(?:19|20)\d{2}\/\d{7}$/.test(v.replace(/\s+/g, '').toUpperCase())
    ? undefined
    : 'Enter a valid NGO Darpan ID, e.g. MH/2017/0123456.';

export const optionalUrl: Check = (v) => {
  const t = v.trim();
  if (!t) return undefined;
  try {
    const u = new URL(t);
    return u.protocol === 'https:' || u.protocol === 'http:' ? undefined : 'Enter a full link starting with https://';
  } catch {
    return 'Enter a full link starting with https://';
  }
};

export const minLength =
  (n: number, message: string): Check =>
  (v) =>
    v.trim().length >= n ? undefined : message;

export const maxLength =
  (n: number, message: string): Check =>
  (v) =>
    v.length <= n ? undefined : message;

/** Runs checks in order and returns the first failure. */
export const firstError = (v: string, ...checks: Check[]) => {
  for (const c of checks) {
    const e = c(v);
    if (e) return e;
  }
  return undefined;
};

/** Removes undefined entries so `Object.keys(errors).length` means "has errors". */
export const compact = (errors: Record<string, string | undefined>): Record<string, string> =>
  Object.fromEntries(Object.entries(errors).filter((e): e is [string, string] => !!e[1]));
