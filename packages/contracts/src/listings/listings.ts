import { z } from 'zod';

import { ImageVariantsSchema } from '../media.js';

import { containsContactInfo } from './contact-info.js';
import { PublicProfileSchema } from './seller.js';

export const LISTING_STATUSES = [
  'draft',
  'pending_review',
  'active',
  'rejected',
  'sold',
  'expired',
  'removed',
] as const;
export type ListingStatus = (typeof LISTING_STATUSES)[number];

export const LISTING_CONDITIONS = ['new', 'like_new', 'good', 'fair', 'for_parts'] as const;
export type ListingCondition = (typeof LISTING_CONDITIONS)[number];

/** Blueprint §4.2. */
export const LISTING_RULES = {
  titleMin: 10,
  titleMax: 70,
  /** Largest share of capital letters in a title. */
  titleMaxCapsRatio: 0.5,
  descriptionMin: 20,
  descriptionMax: 4000,
  landmarkMax: 120,
  photosMax: 10,
  /** US$ 100,000: catches typing mistakes. A category can set a lower maximum. */
  maxPriceMinor: 10_000_000,
  maxRenewals: 3,
  bumpEveryDays: 7,
  soldVisibleDays: 7,
  expiredKeptDays: 60,
  /** The reminder goes out this long before expiry: day 27 of 30. */
  remindDaysBefore: 3,
} as const;

// ── Text ─────────────────────────────────────────────────────────────────────

/** Characters nobody can see. They hide words from checks or turn the text around them. */
const INVISIBLE = /[^\P{Cc}\n\r\t]|[\u00AD\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/gu;

const clean = (value: string) =>
  value.normalize('NFC').replace(/\r\n?/g, '\n').replace(INVISIBLE, '');
const oneLine = (value: string) => clean(value).replace(/\s+/g, ' ').trim();
const paragraphs = (value: string) =>
  clean(value)
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

/** Length as people count it: an emoji is one character. */
export const textLength = (value: string): number => Array.from(value).length;

/**
 * Which rule was broken, in `params.rule` of the issue: apps translate it. The API sends only the
 * English message.
 */
export const LISTING_ISSUE_RULES = [
  'length',
  'caps',
  'phone',
  'contact_way',
  'repeated_photo',
  'free_price',
] as const;
export type ListingIssueRule = (typeof LISTING_ISSUE_RULES)[number];
const rule = (name: ListingIssueRule, error: string) => ({ error, params: { rule: name } });

const lengthBetween = (min: number, max: number) =>
  [
    (value: string) => textLength(value) >= min && textLength(value) <= max,
    rule('length', `must have ${String(min)} to ${String(max)} characters`),
  ] as const;

/** Share of capitals among letters that have a case. 0 for Arabic, which has none. */
export function capsRatio(text: string): number {
  const upper = text.match(/\p{Lu}/gu)?.length ?? 0;
  const lower = text.match(/\p{Ll}/gu)?.length ?? 0;
  return upper === 0 ? 0 : upper / (upper + lower);
}

export const ListingTitleSchema = z
  .string()
  .max(1000)
  .overwrite(oneLine)
  .refine(...lengthBetween(LISTING_RULES.titleMin, LISTING_RULES.titleMax))
  .refine(
    (title) => capsRatio(title) <= LISTING_RULES.titleMaxCapsRatio,
    rule('caps', 'must not be mostly capital letters'),
  )
  .refine(
    (title) => !containsContactInfo(title, 'phone'),
    rule('phone', 'must not contain a phone number'),
  );

export const ListingDescriptionSchema = z
  .string()
  .max(20_000)
  .overwrite(paragraphs)
  .refine(...lengthBetween(LISTING_RULES.descriptionMin, LISTING_RULES.descriptionMax));

// ── POST /v1/listings, PATCH /v1/listings/:id ────────────────────────────────

export const ContactPrefsSchema = z
  .strictObject({
    call: z.boolean(),
    whatsapp: z.boolean(),
    /** Phase 2. */
    chat: z.literal(false).default(false),
  })
  .refine(
    (prefs) => prefs.call || prefs.whatsapp,
    rule('contact_way', 'allow at least one way to contact you'),
  );
export type ContactPrefs = z.infer<typeof ContactPrefsSchema>;

const fields = {
  categoryId: z.uuid(),
  title: ListingTitleSchema,
  /** Phone numbers, links and emails are removed, and the listing is then reviewed. */
  description: ListingDescriptionSchema,
  /** US cents. 0 only together with isFree. */
  priceMinor: z.number().int().nonnegative().max(LISTING_RULES.maxPriceMinor),
  isFree: z.boolean(),
  isNegotiable: z.boolean(),
  condition: z.enum(LISTING_CONDITIONS),
  cityId: z.uuid(),
  districtId: z.uuid().nullable(),
  /** e.g. "near Bakaara market". Never an exact address. */
  landmarkText: z
    .string()
    .max(1000)
    .overwrite(oneLine)
    .refine(...lengthBetween(0, LISTING_RULES.landmarkMax))
    .nullable(),
  /** Checked against the category's attributes: see validateAttributes. */
  attributes: z.record(z.string().max(64), z.unknown()),
  contactPrefs: ContactPrefsSchema,
  /** Processed uploads of yours, in display order; the first one is the cover. */
  mediaIds: z
    .array(z.uuid())
    .max(LISTING_RULES.photosMax)
    .refine(
      (ids) => new Set(ids).size === ids.length,
      rule('repeated_photo', 'must not repeat a photo'),
    ),
};

export const PRICE_FREE_MESSAGE = 'must be 0 for a giveaway and more than 0 otherwise';

export const CreateListingBodySchema = z
  .strictObject({
    ...fields,
    /** Prices are in US dollars for now. */
    currency: z.literal('USD').default('USD'),
    isFree: fields.isFree.default(false),
    isNegotiable: fields.isNegotiable.default(false),
    districtId: fields.districtId.default(null),
    landmarkText: fields.landmarkText.default(null),
    attributes: fields.attributes.default({}),
    contactPrefs: ContactPrefsSchema.default({ call: true, whatsapp: true, chat: false }),
    /** May be empty in a draft; publishing needs at least one. */
    mediaIds: fields.mediaIds.default([]),
  })
  .refine((body) => body.isFree === (body.priceMinor === 0), {
    path: ['priceMinor'],
    ...rule('free_price', PRICE_FREE_MESSAGE),
  })
  .meta({ id: 'CreateListingBody' });
export type CreateListingBody = z.infer<typeof CreateListingBodySchema>;

export const UpdateListingBodySchema = z
  .strictObject(fields)
  .partial()
  .refine((body) => Object.keys(body).length > 0, { error: 'provide at least one field to change' })
  .meta({ id: 'UpdateListingBody' });
export type UpdateListingBody = z.infer<typeof UpdateListingBodySchema>;

// ── Responses ────────────────────────────────────────────────────────────────

const PlaceSchema = z.object({ id: z.uuid(), slug: z.string() });

export const ListingSchema = z
  .object({
    id: z.uuid(),
    status: z.enum(LISTING_STATUSES),
    title: z.string(),
    description: z.string(),
    priceMinor: z.number().int().nonnegative(),
    currency: z.string().length(3),
    isFree: z.boolean(),
    isNegotiable: z.boolean(),
    condition: z.enum(LISTING_CONDITIONS),
    /** Names are in GET /v1/categories and /v1/locations, which apps keep cached. */
    category: PlaceSchema,
    city: PlaceSchema,
    district: PlaceSchema.nullable(),
    landmarkText: z.string().nullable(),
    attributes: z.record(z.string(), z.unknown()),
    contactPrefs: z.object({ call: z.boolean(), whatsapp: z.boolean(), chat: z.boolean() }),
    photos: z.array(
      z.object({
        mediaId: z.uuid(),
        blurhash: z.string().nullable(),
        variants: ImageVariantsSchema,
      }),
    ),
    seller: z.object({
      id: z.uuid(),
      /** null until the seller chose a name. Deleted sellers have no visible listings. */
      displayName: z.string().nullable(),
      avatarUrl: z.url().nullable(),
      memberSince: z.iso.datetime(),
    }),
    viewCount: z.number().int(),
    favoriteCount: z.number().int(),
    publishedAt: z.iso.datetime().nullable(),
    bumpedAt: z.iso.datetime().nullable(),
    soldAt: z.iso.datetime().nullable(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
    /** Only for the seller and staff; null for everybody else. */
    owner: z
      .object({
        /** Set when we refused or removed it: one of MODERATION_REASON_CODES. */
        rejectionReason: z.string().nullable(),
        /** Contact details were removed from the text. */
        contactInfoRemoved: z.boolean(),
        expiresAt: z.iso.datetime().nullable(),
        renewalsLeft: z.number().int(),
        /** When the next free bump is possible; null = now. */
        nextBumpAt: z.iso.datetime().nullable(),
      })
      .nullable(),
  })
  .meta({ id: 'Listing' });
export type Listing = z.infer<typeof ListingSchema>;

// ── GET /v1/listings/:id ─────────────────────────────────────────────────────

/** One listing for its own page: with more about the seller, and about the person who looks. */
export const ListingDetailSchema = ListingSchema.extend({
  seller: PublicProfileSchema,
  /** null when nobody is signed in. */
  viewer: z
    .object({
      isFavorite: z.boolean(),
      /** They can still look, but not get the number. */
      hasBlockedSeller: z.boolean(),
    })
    .nullable(),
}).meta({ id: 'ListingDetail' });
export type ListingDetail = z.infer<typeof ListingDetailSchema>;

/**
 * `error.details` of the NOT_FOUND for a listing that was online once and is gone for good (sold a
 * while ago, expired or removed). By slug, to offer similar ones. Without it: never heard of.
 */
export const ListingGoneSchema = z.object({
  gone: z.object({ category: z.string(), city: z.string() }),
});
export type ListingGone = z.infer<typeof ListingGoneSchema>;

// ── GET /v1/me/listings ──────────────────────────────────────────────────────

export const MyListingsQuerySchema = z.object({
  /** Without it: everything except removed listings. */
  status: z.enum(LISTING_STATUSES).optional(),
  /** `nextCursor` of the previous page. */
  cursor: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type MyListingsQuery = z.infer<typeof MyListingsQuerySchema>;

export const ListingPageSchema = z
  .object({ listings: z.array(ListingSchema), nextCursor: z.uuid().nullable() })
  .meta({ id: 'ListingPage' });
export type ListingPage = z.infer<typeof ListingPageSchema>;
