import { z } from 'zod';
import {
  citySchema,
  darpanIdSchema,
  nameSchema,
  optionalText,
  optionalUrl,
  paginationQuery,
  phoneSchema,
  pincodeSchema,
} from './common';

export const ORG_TYPES = ['ngo', 'orphanage', 'individual'] as const;
export const ORG_STATUSES = ['pending', 'verified', 'rejected'] as const;

/**
 * Full organization profile, used by both POST /organizations and
 * PUT /organizations/me (the onboarding wizard always sends everything).
 */
export const organizationSchema = z
  .object({
    type: z.enum(ORG_TYPES, { error: 'Choose NGO, orphanage or individual in need.' }),
    name: z.string({ error: 'Name is required.' }).trim().min(2, 'Name is required.').max(160, 'Name is too long.'),
    // Blank → null; otherwise must be an NGO Darpan ID (normalised).
    registrationNo: z
      .string()
      .trim()
      .optional()
      .nullable()
      .transform((v) => (v ? v : null))
      .pipe(darpanIdSchema.nullable()),
    description: z
      .string({ error: 'Tell donors about your work.' })
      .trim()
      .min(30, 'Write at least 30 characters so donors understand your work.')
      .max(2000, 'Description is too long (max 2000 characters).'),
    contactPerson: nameSchema,
    contactPhone: phoneSchema,
    address: z.object(
      {
        line1: z.string({ error: 'Address is required.' }).trim().min(5, 'Enter the building and street.').max(200),
        landmark: optionalText(120, 'Landmark is too long.'),
        pincode: pincodeSchema,
      },
      { error: 'Address is required.' },
    ),
    city: citySchema,
    serviceCities: z.array(citySchema).max(20, 'List at most 20 cities.').default([]),
    website: optionalUrl,
    documentUrl: optionalUrl,
    categoryIds: z
      .array(z.number().int().positive(), { error: 'Choose what you accept.' })
      .min(1, 'Choose at least one kind of item you accept.')
      .max(50),
  })
  .refine((o) => o.type === 'individual' || o.registrationNo !== null, {
    path: ['registrationNo'],
    message: 'NGO Darpan ID is required for NGOs and orphanages.',
  })
  // The home city is always a service city; duplicates are dropped.
  .transform((o) => ({
    ...o,
    serviceCities: [...new Set([o.city, ...o.serviceCities])],
    categoryIds: [...new Set(o.categoryIds)],
  }));

export type OrganizationInput = z.infer<typeof organizationSchema>;

const optionalCity = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v ? v : undefined))
  .pipe(citySchema.optional());

const searchText = z.string().trim().max(100).optional().transform((v) => (v ? v : undefined));

/** GET /organizations (public directory) query string. */
export const publicListQuery = z.object({
  city: optionalCity,
  type: z.enum(ORG_TYPES).optional(),
  category: z.coerce.number().int().positive().optional(),
  search: searchText,
  ...paginationQuery,
});

/** GET /admin/organizations query string. */
export const adminListQuery = z.object({
  status: z.enum(ORG_STATUSES).default('pending'),
  city: optionalCity,
  type: z.enum(ORG_TYPES).optional(),
  search: searchText,
  ...paginationQuery,
});

/** PATCH /admin/organizations/:id/verify */
export const verifySchema = z
  .object({
    decision: z.enum(['approve', 'reject', 'revoke'], { error: 'Decision must be approve, reject or revoke.' }),
    reason: z
      .string()
      .trim()
      .max(1000, 'Reason is too long (max 1000 characters).')
      .optional()
      .transform((v) => (v ? v : null)),
  })
  .refine((v) => v.decision === 'approve' || (v.reason !== null && v.reason.length >= 10), {
    path: ['reason'],
    message: 'Explain the reason in at least 10 characters. The organization will see it.',
  });

export type PublicListQuery = z.infer<typeof publicListQuery>;
export type AdminListQuery = z.infer<typeof adminListQuery>;
export type VerifyInput = z.infer<typeof verifySchema>;
