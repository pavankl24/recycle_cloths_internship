import { z } from 'zod';
import { nameSchema, phoneSchema } from './common';

/** PUT /donor/profile — send only what changes. defaultAddressId must be one of your addresses. */
export const updateDonorProfileSchema = z
  .object({
    name: nameSchema.optional(),
    phone: phoneSchema.optional(),
    defaultAddressId: z.uuid({ error: 'Choose one of your saved addresses.' }).optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), {
    message: 'Send at least one field to update.',
  });

export type UpdateDonorProfileInput = z.infer<typeof updateDonorProfileSchema>;
