import { z } from 'zod';

import { LocaleSchema } from './auth.js';
import { LISTING_CONDITIONS, LISTING_RULES } from './listings/listings.js';
import { idOrSlug, ListingCardSchema, SEARCH_SORTS } from './listings/search.js';

// ── Favorites ────────────────────────────────────────────────────────────────

export const FavoritesQuerySchema = z.object({
  /** `nextCursor` of the previous page. */
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  /** Language of place names in the cards. */
  locale: LocaleSchema.default('so').catch('so'),
});
export type FavoritesQuery = z.infer<typeof FavoritesQuerySchema>;

export const FavoriteCardSchema = ListingCardSchema.extend({
  /** Sold listings stay visible for 7 days; anything else that is offline is left out. */
  status: z.enum(['active', 'sold']),
  favoritedAt: z.iso.datetime(),
}).meta({ id: 'FavoriteCard' });
export type FavoriteCard = z.infer<typeof FavoriteCardSchema>;

export const FavoritesPageSchema = z
  .object({ listings: z.array(FavoriteCardSchema), nextCursor: z.string().nullable() })
  .meta({ id: 'FavoritesPage' });
export type FavoritesPage = z.infer<typeof FavoritesPageSchema>;

// ── Saved searches ───────────────────────────────────────────────────────────

export const MAX_SAVED_SEARCHES = 50;

const price = z.number().int().nonnegative().max(LISTING_RULES.maxPriceMinor);

/** The filters of GET /v1/listings, as JSON. Prices are in US cents. */
export const SavedSearchQuerySchema = z
  .strictObject({
    q: z
      .string()
      .overwrite((q) => q.normalize('NFC').replace(/\s+/g, ' ').trim())
      .min(1)
      .max(100)
      .optional(),
    category: idOrSlug.optional(),
    city: idOrSlug.optional(),
    /** A slug needs `city` too. */
    district: idOrSlug.optional(),
    price_min: price.optional(),
    price_max: price.optional(),
    condition: z.array(z.enum(LISTING_CONDITIONS)).min(1).max(10).optional(),
    /** e.g. {"brand": ["samsung", "tecno"]}: one of these. */
    attrs: z
      .record(z.string().regex(/^[A-Za-z0-9_]{1,64}$/), z.array(z.string().max(200)).min(1).max(20))
      .optional(),
    sort: z.enum(SEARCH_SORTS).optional(),
  })
  .refine(
    ({ price_min: min, price_max: max }) => min === undefined || max === undefined || min <= max,
    { path: ['price_max'], error: 'must not be lower than price_min' },
  )
  .refine(
    ({ sort: _sort, attrs, ...filters }) =>
      Object.keys(filters).length > 0 || Object.keys(attrs ?? {}).length > 0,
    { error: 'needs at least one filter' },
  );
export type SavedSearchQuery = z.infer<typeof SavedSearchQuerySchema>;

export const CreateSavedSearchBodySchema = z
  .strictObject({
    query: SavedSearchQuerySchema,
    /** Tell me about new matches. Messages start in Phase 2. */
    notify: z.boolean().default(true),
  })
  .meta({ id: 'CreateSavedSearchBody' });
export type CreateSavedSearchBody = z.infer<typeof CreateSavedSearchBodySchema>;

export const SavedSearchSchema = z
  .object({
    id: z.uuid(),
    query: SavedSearchQuerySchema,
    notify: z.boolean(),
    createdAt: z.iso.datetime(),
  })
  .meta({ id: 'SavedSearch' });
export type SavedSearch = z.infer<typeof SavedSearchSchema>;

export const SavedSearchListSchema = z
  .object({ savedSearches: z.array(SavedSearchSchema) })
  .meta({ id: 'SavedSearchList' });
export type SavedSearchList = z.infer<typeof SavedSearchListSchema>;

// ── Contact ──────────────────────────────────────────────────────────────────

export const CONTACT_CHANNELS = ['call', 'whatsapp'] as const;
export type RevealChannel = (typeof CONTACT_CHANNELS)[number];

export const RevealContactBodySchema = z
  .strictObject({
    channel: z.enum(CONTACT_CHANNELS),
    /** Language of the WhatsApp message and the safety tips. Default: the user's own. */
    locale: LocaleSchema.optional(),
  })
  .meta({ id: 'RevealContactBody' });
export type RevealContactBody = z.infer<typeof RevealContactBodySchema>;

export const SAFETY_TIP_IDS = [
  'meet_in_public',
  'inspect_first',
  'no_advance_payment',
  'never_share_pin',
] as const;

export const ContactSchema = z
  .object({
    channel: z.enum(CONTACT_CHANNELS),
    /** E.164, e.g. +252611234567. */
    phone: z.string(),
    /** Opens WhatsApp with a finished message. null when the seller does not use WhatsApp. */
    whatsappUrl: z.url().nullable(),
    /** Always show these before the call or chat starts. */
    safetyTips: z.array(z.object({ id: z.enum(SAFETY_TIP_IDS), text: z.string() })),
  })
  .meta({ id: 'Contact' });
export type Contact = z.infer<typeof ContactSchema>;
