import { z } from 'zod';
import { optionalText, paginationQuery } from './common';

/** ISO 8601 with an offset (e.g. "2026-12-08T10:00:00+05:30" or "…Z"). Stored as UTC. */
const isoTime = (label: string) =>
  z
    .string({ error: `${label} is required.` })
    .refine((v) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.test(v) && !Number.isNaN(Date.parse(v)), {
      message: `${label} must be a date and time with a time zone.`,
    })
    .transform((v) => new Date(v).toISOString());

const reasonText = (min: number) =>
  z.string({ error: 'Please give a reason.' }).trim().min(min, `Please give a short reason (at least ${min} characters).`).max(500, 'Keep it under 500 characters.');

/** Accepts slotStart/slotEnd (camelCase) or slot_start/slot_end. */
const rawSlot = {
  slotStart: z.string().optional(),
  slotEnd: z.string().optional(),
  slot_start: z.string().optional(),
  slot_end: z.string().optional(),
  note: optionalText(500, 'Keep the note under 500 characters.'),
};
const normalized = { slotStart: isoTime('Start time'), slotEnd: isoTime('End time'), note: z.string().nullable() };

export const slotSchema = z
  .object(rawSlot)
  .transform((b) => ({ slotStart: b.slotStart ?? b.slot_start, slotEnd: b.slotEnd ?? b.slot_end, note: b.note }))
  .pipe(z.object(normalized));
export type SlotInput = z.infer<typeof slotSchema>;

/** Same as a slot, plus the reason for moving the pickup. */
export const rescheduleSchema = z
  .object({ ...rawSlot, reason: reasonText(3) })
  .transform((b) => ({ slotStart: b.slotStart ?? b.slot_start, slotEnd: b.slotEnd ?? b.slot_end, note: b.note, reason: b.reason }))
  .pipe(z.object({ ...normalized, reason: z.string() }));
export type RescheduleInput = z.infer<typeof rescheduleSchema>;

export const acceptSlotSchema = z.object({ reason: z.string().max(500).optional().nullable() }).optional();
export const declineSlotSchema = z.object({ reason: reasonText(3) });

export const collectedSchema = z.object({ note: optionalText(500, 'Keep the note under 500 characters.') });
export const distributedSchema = z.object({
  note: optionalText(500, 'Keep the note under 500 characters.'),
  beneficiaries_helped: z.number().int().min(0).max(100_000).nullable().optional(),
  beneficiariesHelped: z.number().int('Enter a whole number.').min(0, 'Enter 0 or more.').max(100_000, 'That number looks too large.').nullable().optional(),
});
export const ngoCancelSchema = z.object({ reason: reasonText(3) });

export const ratingSchema = z.object({
  score: z.number({ error: 'Choose 1 to 5 stars.' }).int().min(1, 'Choose 1 to 5 stars.').max(5, 'Choose 1 to 5 stars.'),
  comment: optionalText(1000, 'Keep the comment under 1000 characters.'),
});

const dateOnly = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD.')
  .optional();

export const HISTORY_SORTS = ['newest', 'oldest', 'updated', 'pickup'] as const;
export const historyQuery = z.object({
  status: z
    .string()
    .optional()
    .transform((v) => (v ? v.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean) : undefined))
    .pipe(
      z
        .array(z.enum(['DRAFT', 'REQUESTED', 'ACCEPTED', 'SCHEDULED', 'COLLECTED', 'DISTRIBUTED', 'REJECTED', 'CANCELLED', 'EXPIRED', 'DISPUTED']))
        .optional(),
    ),
  from: dateOnly,
  to: dateOnly,
  category: z.coerce.number().int().positive().optional(),
  search: z.string().trim().max(100).optional(),
  sort: z.enum(HISTORY_SORTS).default('newest'),
  ...paginationQuery,
});
export type HistoryQuery = z.infer<typeof historyQuery>;
