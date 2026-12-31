import { z } from 'zod';

/** Public signs of trust (blueprint §4.5). */
export const BADGES = ['phone_verified', 'id_verified', 'pro_seller'] as const;
export type Badge = (typeof BADGES)[number];

/** What everybody may know about somebody who sells. */
export const PublicProfileSchema = z
  .object({
    id: z.uuid(),
    /** null until they chose a name. */
    displayName: z.string().nullable(),
    avatarUrl: z.url().nullable(),
    memberSince: z.iso.datetime(),
    badges: z.array(z.enum(BADGES)),
    /** Listings online now. */
    activeListings: z.number().int().nonnegative(),
  })
  .meta({ id: 'PublicProfile' });
export type PublicProfile = z.infer<typeof PublicProfileSchema>;
