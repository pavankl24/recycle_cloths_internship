import { z } from 'zod';
import { nameSchema, paginationQuery, passwordSchema, phoneSchema } from './common';

/**
 * PUT /users/me — every field optional; send only what changes.
 * Email and role are deliberately not editable here. Passwords are changed
 * through POST /users/me/password (which also ends the other sessions), so
 * password fields are rejected here instead of being silently ignored.
 */
export const updateMeSchema = z
  .object({
    name: nameSchema.optional(),
    phone: phoneSchema.optional(),
    currentPassword: z.never({ error: 'Use POST /users/me/password to change your password.' }).optional(),
    newPassword: z.never({ error: 'Use POST /users/me/password to change your password.' }).optional(),
  })
  .refine((v) => v.name !== undefined || v.phone !== undefined, {
    message: 'Send at least one field to update.',
  });

export const changePasswordSchema = z.object({
  currentPassword: z.string({ error: 'Enter your current password.' }).min(1, 'Enter your current password.').max(128),
  newPassword: passwordSchema,
});

/** POST /users/me/phone/verify */
export const verifyOtpSchema = z.object({
  code: z
    .string({ error: 'Enter the 6-digit code.' })
    .trim()
    .regex(/^\d{6}$/, 'Enter the 6-digit code we sent you.'),
});

/** GET /notifications */
export const notificationListQuery = z.object({
  ...paginationQuery,
  unread: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});

export type UpdateMeInput = z.infer<typeof updateMeSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
