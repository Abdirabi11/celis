import { z } from 'zod';

/** Largest accepted upload (blueprint §3.4). Apps resize to 1600 px first, so real uploads are ~10× smaller. */
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export const UPLOAD_URL_TTL_SEC = 600;

export const UPLOAD_CONTENT_TYPES = [
  'image/jpeg',
  'image/webp',
  'image/png',
  'image/heic',
] as const;
export type UploadContentType = (typeof UPLOAD_CONTENT_TYPES)[number];

/** Kinds a user may upload through POST /v1/media/upload-url. */
export const UPLOAD_KINDS = ['listing', 'avatar'] as const;
export type UploadKind = (typeof UPLOAD_KINDS)[number];

export const MEDIA_STATUSES = ['uploading', 'processing', 'ready', 'rejected'] as const;
export type MediaStatus = (typeof MEDIA_STATUSES)[number];

/** Why an upload was refused. Clients translate these; add new ones freely. */
export const MEDIA_REJECTION_REASONS = [
  /** The file is not a JPEG, PNG, WebP or HEIC image, whatever its name says. */
  'not_an_image',
  /** The image is damaged or incomplete. */
  'unreadable',
  /** Too many pixels. */
  'too_many_pixels',
  /** The bytes do not match the SHA-256 given when asking for the upload URL. */
  'checksum_mismatch',
  /** Refused by the automatic safety check; a moderator can look at it. */
  'unsafe',
] as const;
export type MediaRejectionReason = (typeof MEDIA_REJECTION_REASONS)[number];

// ── POST /v1/media/upload-url ────────────────────────────────────────────────

export const UploadUrlBodySchema = z
  .strictObject({
    kind: z.enum(UPLOAD_KINDS),
    contentType: z.enum(UPLOAD_CONTENT_TYPES),
    /** Exact file size. The upload URL accepts only this many bytes. */
    bytes: z.number().int().positive().max(MAX_UPLOAD_BYTES),
    /** Lower-case hex SHA-256 of the file. */
    sha256: z.string().regex(/^[0-9a-f]{64}$/, 'must be 64 lower-case hex characters'),
  })
  .meta({ id: 'UploadUrlBody' });
export type UploadUrlBody = z.infer<typeof UploadUrlBodySchema>;

export const UploadUrlResponseSchema = z
  .object({
    mediaId: z.uuid(),
    /**
     * `uploading`: PUT the file to `uploadUrl`, then call complete. `processing` or
     * `ready`: you already uploaded this file, so there is nothing to send.
     */
    status: z.enum(['uploading', 'processing', 'ready']),
    uploadUrl: z.url().nullable(),
    /** Send exactly these headers with the PUT. */
    headers: z.record(z.string(), z.string()),
    expiresAt: z.iso.datetime().nullable(),
  })
  .meta({ id: 'UploadUrlResponse' });
export type UploadUrlResponse = z.infer<typeof UploadUrlResponseSchema>;

// ── GET /v1/media/:id, POST /v1/media/:id/complete ───────────────────────────

export const ImageVariantSchema = z
  .object({
    /** Never changes content: cache it forever. */
    url: z.url(),
    w: z.number().int().positive(),
    h: z.number().int().positive(),
    bytes: z.number().int().positive(),
  })
  .meta({ id: 'ImageVariant' });
export type ImageVariant = z.infer<typeof ImageVariantSchema>;

export const VARIANT_NAMES = ['thumb', 'card', 'full', 'fullAvif'] as const;
export type VariantName = (typeof VARIANT_NAMES)[number];

export const ImageVariantsSchema = z
  .object({
    /** Up to 200 px wide, WebP. */
    thumb: ImageVariantSchema,
    /** Up to 400 px wide, WebP, at most 25 KB. */
    card: ImageVariantSchema,
    /** Up to 1080 px wide, WebP, at most 120 KB, watermarked. */
    full: ImageVariantSchema,
    /** Same picture as `full`, as AVIF. */
    fullAvif: ImageVariantSchema,
  })
  .meta({ id: 'ImageVariants' });
export type ImageVariants = z.infer<typeof ImageVariantsSchema>;

/** An upload as its owner sees it. */
export const MediaSchema = z
  .object({
    id: z.uuid(),
    kind: z.enum(UPLOAD_KINDS),
    status: z.enum(MEDIA_STATUSES),
    /** Set when status is `rejected`. */
    rejectionReason: z.enum(MEDIA_REJECTION_REASONS).nullable(),
    /** Size of the original, upright. null until processed. */
    width: z.number().int().positive().nullable(),
    height: z.number().int().positive().nullable(),
    blurhash: z.string().nullable(),
    variants: ImageVariantsSchema.nullable(),
    createdAt: z.iso.datetime(),
  })
  .meta({ id: 'Media' });
export type Media = z.infer<typeof MediaSchema>;
