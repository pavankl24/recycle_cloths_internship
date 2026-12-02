import { z } from 'zod';
import { citySchema, optionalText, pincodeSchema } from './common';

export const ADDRESS_LABELS = ['Home', 'Work', 'Other'] as const;

const coordinate = (min: number, max: number) => z.number().min(min).max(max).nullable().optional();

/** Body for POST /addresses and PUT /addresses/:id (PUT replaces all fields). */
export const addressSchema = z
  .object({
    label: z.enum(ADDRESS_LABELS, { error: 'Choose Home, Work or Other.' }).default('Home'),
    line1: z
      .string({ error: 'Address is required.' })
      .trim()
      .min(5, 'Enter the house number and street.')
      .max(200, 'Address is too long.'),
    landmark: optionalText(120, 'Landmark is too long.'),
    city: citySchema,
    pincode: pincodeSchema,
    lat: coordinate(-90, 90),
    lng: coordinate(-180, 180),
    /** Make this the default pickup address. The first address is always default. */
    isDefault: z.boolean().optional(),
  })
  .refine((a) => (a.lat == null) === (a.lng == null), {
    path: ['lat'],
    message: 'Send both latitude and longitude, or neither.',
  });

export type AddressInput = z.infer<typeof addressSchema>;
