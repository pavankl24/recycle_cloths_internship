import { z } from 'zod';

/** Trimmed, lower-cased email (trim/lowercase run before the format check). */
export const emailSchema = z
  .string({ error: 'Email is required.' })
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: 'Enter a valid email address.' }).max(254));

/**
 * Indian mobile number (TRAI numbering plan): 10 digits starting with 6–9,
 * optionally prefixed by +91, 91 or the trunk prefix 0.
 * Accepts "98765 43210", "+91-98765-43210", "098765 43210", "(+91) 9876543210".
 * Always stored in E.164 form: "+919876543210".
 */
const INDIAN_MOBILE = /^(?:\+91|91|0)?([6-9]\d{9})$/;

export const phoneSchema = z
  .string({ error: 'Mobile number is required.' })
  .trim()
  .transform((v) => v.replace(/[\s\-().]/g, ''))
  .pipe(
    z
      .string()
      .regex(INDIAN_MOBILE, 'Enter a valid 10-digit Indian mobile number starting with 6, 7, 8 or 9.')
      .transform((v) => `+91${INDIAN_MOBILE.exec(v)![1]}`),
  );

/**
 * NGO Darpan Unique ID (NITI Aayog), the national identifier for Indian NGOs:
 * <2-letter state code>/<4-digit year>/<7-digit number>, e.g. "MH/2017/0123456".
 * Input is upper-cased and spaces are removed, so "mh / 2017 / 0123456" is accepted.
 */
const DARPAN_ID = /^[A-Z]{2}\/(?:19|20)\d{2}\/\d{7}$/;

export const darpanIdSchema = z
  .string()
  .transform((v) => v.replace(/\s+/g, '').toUpperCase())
  .pipe(z.string().regex(DARPAN_ID, 'Enter a valid NGO Darpan ID, e.g. MH/2017/0123456.'));

export const nameSchema = z
  .string({ error: 'Name is required.' })
  .trim()
  .min(1, 'Name is required.')
  .max(120, 'Name is too long.');

// Upper bound keeps PBKDF2 input small; min length is the main strength rule.
export const passwordSchema = z
  .string({ error: 'Password is required.' })
  .min(8, 'Password must be at least 8 characters.')
  .max(128, 'Password must be at most 128 characters.');

/** Indian PIN code: 6 digits, first digit 1–9. */
export const pincodeSchema = z
  .string({ error: 'PIN code is required.' })
  .trim()
  .regex(/^[1-9][0-9]{5}$/, 'Enter a valid 6-digit PIN code.');

/**
 * City names are stored in Title Case ("bengaluru " → "Bengaluru") so that
 * filters and the service_cities array can use exact matches.
 */
export const toTitleCase = (v: string) =>
  v
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase()
    .replace(/(^|[\s-])(\p{L})/gu, (_, sep: string, ch: string) => sep + ch.toUpperCase());

export const citySchema = z
  .string({ error: 'City is required.' })
  .trim()
  .min(2, 'City is required.')
  .max(80, 'City name is too long.')
  .regex(/^[\p{L} .'-]+$/u, 'City can contain letters, spaces, dots and hyphens only.')
  .transform(toTitleCase);

/** Optional free-text field: trims, and turns "" into null. */
export const optionalText = (max: number, tooLong = `Must be at most ${max} characters.`) =>
  z
    .string()
    .trim()
    .max(max, tooLong)
    .optional()
    .nullable()
    .transform((v) => (v ? v : null));

/** http(s) URL or null. */
export const optionalUrl = z
  .string()
  .trim()
  .max(300, 'Link is too long.')
  .optional()
  .nullable()
  .transform((v) => (v ? v : null))
  .pipe(
    z
      .url({ protocol: /^https?$/, error: 'Enter a full link starting with https://' })
      .nullable(),
  );


/** ?page=&pageSize= with sane bounds. */
export const paginationQuery = {
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(12),
};

export interface Page<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export const toPage = <T>(items: T[], total: number, page: number, pageSize: number): Page<T> => ({
  items,
  page,
  pageSize,
  total,
  totalPages: Math.max(1, Math.ceil(total / pageSize)),
});
