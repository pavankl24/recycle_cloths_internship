import { z } from 'zod';
import { optionalText, paginationQuery } from './common';

export const ITEM_CONDITIONS = ['new', 'like_new', 'good', 'fair'] as const;
export const MAX_ITEM_ROWS = 20;
export const MAX_QUANTITY = 500;

const uuid = (message: string) => z.uuid({ error: message }).transform((v) => v.toLowerCase());

const itemSchema = z.object({
  categoryId: z.number({ error: 'Choose a category.' }).int().positive('Choose a category.'),
  quantity: z
    .number({ error: 'Enter how many.' })
    .int('Enter a whole number.')
    .min(1, 'At least 1.')
    .max(MAX_QUANTITY, `At most ${MAX_QUANTITY} per row.`),
  condition: z.enum(ITEM_CONDITIONS, { error: 'Choose the condition.' }),
  notes: optionalText(200, 'Keep notes under 200 characters.'),
});

/** Body for POST /donations and PUT /donations/:id (PUT replaces everything). */
export const donationSchema = z
  .object({
    items: z
      .array(itemSchema, { error: 'Add at least one item.' })
      .min(1, 'Add at least one item.')
      .max(MAX_ITEM_ROWS, `You can add up to ${MAX_ITEM_ROWS} item rows per donation.`),
    /** Optional while drafting; required before the donation is sent. */
    pickupAddressId: uuid('Choose one of your saved addresses.').nullable().optional(),
    preferredNote: optionalText(500, 'Keep the note under 500 characters.'),
  })
  .superRefine((d, ctx) => {
    const seen = new Map<string, number>();
    d.items.forEach((item, i) => {
      const key = `${item.categoryId}:${item.condition}`;
      if (seen.has(key)) {
        ctx.addIssue({
          code: 'custom',
          path: ['items', i, 'categoryId'],
          message: `Same category and condition as row ${seen.get(key)! + 1}. Combine them into one row.`,
        });
      } else seen.set(key, i);
    });
  });
export type DonationInput = z.infer<typeof donationSchema>;

export const requestSchema = z.object({ orgId: uuid('Choose an organization.') });

const reasonText = z.string().trim().max(500, 'Keep it under 500 characters.');

/** Reason is required for accepted donations; the state machine enforces that. */
export const cancelSchema = z.object({ reason: reasonText.optional().nullable() });
export const acceptSchema = z.object({ note: reasonText.optional().nullable() });
export const rejectSchema = z.object({
  reason: z.string({ error: 'Please give a reason.' }).trim().min(3, 'Please give a short reason (at least 3 characters).').max(500, 'Keep it under 500 characters.'),
});

export const DONOR_STATUS_FILTERS = ['DRAFT', 'REQUESTED', 'ACCEPTED', 'SCHEDULED', 'COLLECTED', 'DISTRIBUTED', 'REJECTED', 'CANCELLED', 'EXPIRED', 'DISPUTED'] as const;

export const donorListQuery = z.object({
  status: z.enum(DONOR_STATUS_FILTERS).optional(),
  ...paginationQuery,
});
export type DonorListQuery = z.infer<typeof donorListQuery>;

/** NGO inbox tabs map onto collection_requests.status. */
export const REQUEST_TABS = ['pending', 'accepted', 'rejected', 'expired', 'cancelled'] as const;
export type RequestTab = (typeof REQUEST_TABS)[number];

export const ngoListQuery = z.object({
  status: z.enum(REQUEST_TABS).default('pending'),
  ...paginationQuery,
});
export type NgoListQuery = z.infer<typeof ngoListQuery>;

export const suggestQuery = z
  .object({
    donationId: z.uuid().optional(),
    donation_id: z.uuid().optional(),
    type: z.enum(['ngo', 'orphanage', 'individual']).optional(),
    category: z.coerce.number().int().positive().optional(),
  })
  .transform((q, ctx) => {
    const donationId = (q.donationId ?? q.donation_id)?.toLowerCase();
    if (!donationId) {
      ctx.addIssue({ code: 'custom', path: ['donationId'], message: 'donationId is required.' });
      return z.NEVER;
    }
    return { donationId, type: q.type, category: q.category };
  });
