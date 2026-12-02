import { z } from 'zod';
import { nameSchema, passwordSchema, phoneSchema } from './common';

/**
 * PUT /users/me — every field optional; send only what changes.
 * Email and role are deliberately not editable here.
 */
export const updateMeSchema = z
  .object({
    name: nameSchema.optional(),
    phone: phoneSchema.optional(),
    currentPassword: z.string().max(128).optional(),
    newPassword: passwordSchema.optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), {
    message: 'Send at least one field to update.',
  })
  .refine((v) => v.newPassword === undefined || !!v.currentPassword, {
    path: ['currentPassword'],
    message: 'Enter your current password to set a new one.',
  });

export type UpdateMeInput = z.infer<typeof updateMeSchema>;
