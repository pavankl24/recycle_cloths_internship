import { z } from 'zod';
import { darpanIdSchema, emailSchema, nameSchema, passwordSchema, phoneSchema } from './common';

const baseRegister = {
  name: nameSchema,
  email: emailSchema,
  phone: phoneSchema,
  password: passwordSchema,
};

const organizationSchema = z
  .object({
    type: z.enum(['ngo', 'orphanage', 'individual'], {
      error: 'Choose NGO, orphanage or individual beneficiary.',
    }),
    name: z.string().trim().min(1, 'Organization name is required.').max(160),
    // Blank → null; anything else must be a valid NGO Darpan ID (normalised).
    registrationNo: z
      .string()
      .trim()
      .optional()
      .transform((v) => (v ? v : null))
      .pipe(darpanIdSchema.nullable()),
    city: z.string().trim().min(1, 'City is required.').max(80),
  })
  // Registered bodies must give a Darpan ID; individuals usually have none (optional).
  .refine((o) => o.type === 'individual' || o.registrationNo !== null, {
    path: ['registrationNo'],
    message: 'NGO Darpan ID is required for NGOs and orphanages.',
  });

/**
 * Only donor and ngo can self-register. "admin" is rejected by the
 * discriminator, so an attacker cannot create an admin account.
 */
export const registerSchema = z.discriminatedUnion(
  'role',
  [
    z.object({ role: z.literal('donor'), ...baseRegister }),
    // Phase 2: the organization profile is normally completed afterwards in the
    // onboarding wizard (POST /organizations). Sending it here still works (Phase 1 clients).
    z.object({ role: z.literal('ngo'), ...baseRegister, organization: organizationSchema.optional() }),
  ],
  { error: 'Role must be "donor" or "ngo".' },
);

export const loginSchema = z.object({
  email: emailSchema,
  // Do not apply strength rules on login; just bound the size.
  password: z.string({ error: 'Password is required.' }).min(1, 'Password is required.').max(128),
});

/** POST /auth/refresh and /auth/logout. */
export const refreshSchema = z.object({
  refreshToken: z.string({ error: 'refreshToken is required.' }).min(20).max(200),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
