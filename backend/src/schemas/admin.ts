import { z } from 'zod';
import { citySchema, optionalText, paginationQuery } from './common';

const STATUSES = ['DRAFT', 'REQUESTED', 'ACCEPTED', 'SCHEDULED', 'COLLECTED', 'DISTRIBUTED', 'REJECTED', 'CANCELLED', 'EXPIRED', 'DISPUTED'] as const;
const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD.');
const uuid = z.uuid().transform((v) => v.toLowerCase());

// ── Complaints ──────────────────────────────────────────────────────────────

export const COMPLAINT_TYPES = ['no_show', 'item_mismatch', 'behaviour', 'other'] as const;
export const COMPLAINT_STATUSES = ['open', 'in_review', 'resolved', 'dismissed'] as const;

export const createComplaintSchema = z.object({
  donationId: uuid.optional(),
  donation_id: uuid.optional(),
  type: z.enum(COMPLAINT_TYPES, { error: 'Choose what went wrong.' }),
  description: z
    .string({ error: 'Describe the problem.' })
    .trim()
    .min(10, 'Please describe the problem (at least 10 characters).')
    .max(2000, 'Keep it under 2000 characters.'),
}).transform((b, ctx) => {
  const donationId = b.donationId ?? b.donation_id;
  if (!donationId) {
    ctx.addIssue({ code: 'custom', path: ['donationId'], message: 'Choose the donation.' });
    return z.NEVER;
  }
  return { donationId, type: b.type, description: b.description };
});
export type CreateComplaintInput = z.infer<typeof createComplaintSchema>;

export const adminComplaintsQuery = z.object({
  status: z.enum(COMPLAINT_STATUSES).optional(),
  type: z.enum(COMPLAINT_TYPES).optional(),
  ...paginationQuery,
});
export type AdminComplaintsQuery = z.infer<typeof adminComplaintsQuery>;

export const complaintActionSchema = z
  .object({
    action: z.enum(['start_review', 'resolve', 'dismiss']),
    resolution_note: z.string().trim().max(1000, 'Keep it under 1000 characters.').optional(),
    resolutionNote: z.string().trim().max(1000, 'Keep it under 1000 characters.').optional(),
    donation_outcome: z.enum(['restore', 'cancel']).optional(),
    donationOutcome: z.enum(['restore', 'cancel']).optional(),
  })
  .transform((b) => ({
    action: b.action,
    note: (b.resolutionNote ?? b.resolution_note ?? '').trim(),
    outcome: b.donationOutcome ?? b.donation_outcome,
  }))
  .superRefine((b, ctx) => {
    if (b.action !== 'start_review' && b.note.length < 5) {
      ctx.addIssue({ code: 'custom', path: ['resolutionNote'], message: 'Write a resolution note (at least 5 characters). Both parties will see it.' });
    }
    if (b.action === 'resolve' && !b.outcome) {
      ctx.addIssue({ code: 'custom', path: ['donationOutcome'], message: 'Choose what happens to the donation: restore or cancel.' });
    }
  });
export type ComplaintActionInput = z.infer<typeof complaintActionSchema>;

// ── Monitoring ──────────────────────────────────────────────────────────────

export const adminDonationsQuery = z.object({
  status: z.enum(STATUSES).optional(),
  city: citySchema.optional(),
  org_id: uuid.optional(),
  orgId: uuid.optional(),
  donor: z.string().trim().max(120).optional(),
  from: dateOnly.optional(),
  to: dateOnly.optional(),
  search: z.string().trim().max(100).optional(),
  flagged: z.enum(['true', 'false']).optional().transform((v) => v === 'true'),
  ...paginationQuery,
}).transform((q) => ({ ...q, orgId: q.orgId ?? q.org_id }));
export type AdminDonationsQuery = z.infer<typeof adminDonationsQuery>;

export const adminDonorsQuery = z.object({
  search: z.string().trim().max(100).optional(),
  city: citySchema.optional(),
  ...paginationQuery,
});
export type AdminDonorsQuery = z.infer<typeof adminDonorsQuery>;

export const suspendSchema = z.object({
  reason: z.string({ error: 'Give a reason.' }).trim().min(10, 'Give a reason (at least 10 characters). The organization will see it.').max(1000),
});

// ── Categories ──────────────────────────────────────────────────────────────

const categoryName = z
  .string({ error: 'Name is required.' })
  .trim()
  .min(2, 'Name is required.')
  .max(80, 'Keep the name under 80 characters.');

export const createCategorySchema = z.object({
  name: categoryName,
  parentId: z.number().int().positive().nullable().optional(),
  description: optionalText(300, 'Keep the description under 300 characters.'),
});
export const updateCategorySchema = z.object({
  name: categoryName,
  description: optionalText(300, 'Keep the description under 300 characters.'),
});
export const categoryActiveSchema = z.object({ active: z.boolean() });
export const reorderCategoriesSchema = z.object({
  parentId: z.number().int().positive().nullable(),
  orderedIds: z.array(z.number().int().positive()).min(1).max(200),
});

// ── KPIs ────────────────────────────────────────────────────────────────────

/** Default period: the last 12 weeks (84 India-time days, today included). */
function withDefaults(q: { from?: string; to?: string }) {
  const today = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
  const to = q.to ?? today;
  const fromDefault = new Date(`${to}T00:00:00Z`);
  fromDefault.setUTCDate(fromDefault.getUTCDate() - 83);
  return { from: q.from ?? fromDefault.toISOString().slice(0, 10), to };
}
const fromBeforeTo = { path: ['from'], message: '"From" must be on or before "to".' };

export const kpiQuery = z
  .object({ from: dateOnly.optional(), to: dateOnly.optional(), city: citySchema.optional() })
  .transform((q) => ({ ...withDefaults(q), city: q.city }))
  .refine((q) => q.from <= q.to, fromBeforeTo);
export type KpiQuery = z.infer<typeof kpiQuery>;

export const timeseriesQuery = z
  .object({
    metric: z.enum(['created', 'collected', 'distributed', 'items']).default('created'),
    interval: z.enum(['week', 'month']).default('week'),
    from: dateOnly.optional(),
    to: dateOnly.optional(),
    city: citySchema.optional(),
  })
  .transform((q) => ({ ...withDefaults(q), city: q.city, metric: q.metric, interval: q.interval }))
  .refine((q) => q.from <= q.to, fromBeforeTo);
export type TimeseriesQuery = z.infer<typeof timeseriesQuery>;
