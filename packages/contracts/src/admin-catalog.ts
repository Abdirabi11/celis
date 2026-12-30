import { z } from 'zod';

import { ATTRIBUTE_RULES } from './catalog/attribute-schema.js';

import type { AttributeType } from './catalog/attribute-schema.js';
import type { ValidationIssue } from './errors.js';

// Requests and responses of /v1/admin/categories, attributes, regions, cities and districts.

/** Levels of the category tree. */
export const MAX_CATEGORY_DEPTH = 3;

/** `details.reason` of CONFLICT answers. */
export const CATALOG_CONFLICTS = [
  /** The slug or key exists. */
  'taken',
  /** Listings are only in categories without subcategories. */
  'has_listings',
  'has_children',
  /** More than MAX_CATEGORY_DEPTH levels. */
  'too_deep',
  /** A category cannot be inside itself. */
  'cycle',
  /** The list changed since it was loaded. */
  'outdated',
  /** Users chose this place. */
  'in_use',
] as const;
export type CatalogConflict = (typeof CATALOG_CONFLICTS)[number];

const text = (max: number) => z.string().normalize('NFC').trim().min(1).max(max);
const translation = text(80).nullable().default(null);

/** Somali is needed: it is shown where another language is missing. */
export const LocalizedNamesSchema = z.strictObject({
  so: text(80),
  en: translation,
  ar: translation,
});
export type LocalizedNames = z.infer<typeof LocalizedNamesSchema>;

const storedNames = z.object({
  so: z.string(),
  en: z.string().nullable(),
  ar: z.string().nullable(),
});

/** In web addresses and stored searches, so it never changes. */
export const SlugSchema = z
  .string()
  .max(60)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'must be lower case letters, digits and single hyphens')
  // Addresses accept an ID or a slug.
  .refine((slug) => !z.uuid().safeParse(slug).success, { error: 'must not look like an ID' });

const price = z.number().int().nonnegative().max(1_000_000_000_00);

// ── Attributes ───────────────────────────────────────────────────────────────

export const ATTRIBUTE_TYPES = Object.keys(ATTRIBUTE_RULES) as [AttributeType, ...AttributeType[]];

/** In the `attributes` of listings, so it never changes. */
export const AttributeKeySchema = z
  .string()
  .regex(/^[a-z][a-z0-9_]{0,39}$/, 'must be lower case letters, digits and _')
  .refine((key) => !(key in {}), { error: 'is reserved' });
export const OptionValueSchema = z
  .string()
  .regex(/^[a-z0-9][a-z0-9_.-]{0,39}$/, 'must be lower case letters, digits, _ . and -');

const rules = z.record(z.string(), z.union([z.number(), z.boolean()]));
const optionsInput = z
  .array(z.strictObject({ value: OptionValueSchema, labels: LocalizedNamesSchema }))
  .max(200);

const attributeFields = {
  labels: LocalizedNamesSchema,
  required: z.boolean(),
  filterable: z.boolean(),
  unit: text(12).nullable(),
  /** See ATTRIBUTE_RULES: which rules exist depends on the type. */
  validation: rules,
  /** enum and multi_enum: all of them, in order. */
  options: optionsInput,
};

export const hasOptions = (type: AttributeType): boolean =>
  type === 'enum' || type === 'multi_enum';

/** What only the type can tell: which rules it knows and whether it has options. */
export function attributeIssues(
  type: AttributeType,
  { validation, options }: { validation: unknown; options: readonly { value: string }[] },
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const add = (path: string, message: string, code = 'custom') =>
    issues.push({ path, message, code });

  const parsed = ATTRIBUTE_RULES[type].safeParse(validation);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      add(['validation', ...issue.path].join('.'), issue.message, issue.code);
    }
  } else {
    const { min, max, minLength, maxLength } = parsed.data as Partial<Record<string, number>>;
    if (min !== undefined && max !== undefined && min > max) {
      add('validation.max', 'must not be below the minimum');
    }
    if (minLength !== undefined && maxLength !== undefined && minLength > maxLength) {
      add('validation.maxLength', 'must not be below the minimum');
    }
  }
  if (!hasOptions(type)) {
    if (options.length > 0) add('options', 'only exist for choices');
  } else if (options.length === 0) {
    add('options', 'needs at least one', 'too_small');
  }
  const seen = new Set<string>();
  options.forEach(({ value }, index) => {
    if (seen.has(value)) add(`options.${String(index)}.value`, 'exists twice');
    seen.add(value);
  });
  return issues;
}

export const CreateAttributeBodySchema = z
  .strictObject({
    key: AttributeKeySchema,
    type: z.enum(ATTRIBUTE_TYPES),
    ...attributeFields,
    required: attributeFields.required.default(false),
    filterable: attributeFields.filterable.default(false),
    unit: attributeFields.unit.default(null),
    validation: attributeFields.validation.default({}),
    options: attributeFields.options.default([]),
  })
  .superRefine((body, context) => {
    for (const { path, message } of attributeIssues(body.type, body)) {
      context.addIssue({ code: 'custom', path: path.split('.'), message });
    }
  })
  .meta({ id: 'CreateAttributeBody' });
export type CreateAttributeBody = z.infer<typeof CreateAttributeBodySchema>;

const notEmpty = [
  (body: object) => Object.keys(body).length > 0,
  { error: 'provide at least one field to change' },
] as const;

export const UpdateAttributeBodySchema = z
  .strictObject({
    ...attributeFields,
    /** Yes, remove options that listings use. */
    acknowledged: z.boolean(),
  })
  .partial()
  .refine(...notEmpty)
  .meta({ id: 'UpdateAttributeBody' });
export type UpdateAttributeBody = z.infer<typeof UpdateAttributeBodySchema>;

export const DeleteAttributeQuerySchema = z.object({
  /** Yes, although it is required or in use. */
  acknowledged: z.enum(['true', 'false']).default('false'),
});
export type DeleteAttributeQuery = z.infer<typeof DeleteAttributeQuerySchema>;

/** `details` of ATTRIBUTE_IN_USE: what to think about before removing it. */
export const AttributeUsageSchema = z.object({
  isRequired: z.boolean(),
  /** Listings with a value (or with a removed option); it stays stored. */
  listings: z.number().int(),
  activeListings: z.number().int(),
  /** Stored searches that filter by it; they stop working. */
  savedSearches: z.number().int(),
});
export type AttributeUsage = z.infer<typeof AttributeUsageSchema>;

export const AdminAttributeSchema = z
  .object({
    id: z.uuid(),
    categoryId: z.uuid(),
    key: z.string(),
    type: z.enum(ATTRIBUTE_TYPES),
    ...attributeFields,
    labels: storedNames,
    unit: z.string().nullable(),
    options: z.array(z.object({ value: z.string(), labels: storedNames })),
  })
  .meta({ id: 'AdminAttribute' });
export type AdminAttribute = z.infer<typeof AdminAttributeSchema>;

// ── Categories ───────────────────────────────────────────────────────────────

const categoryFields = {
  /** null: a main category. */
  parentId: z.uuid().nullable(),
  names: LocalizedNamesSchema,
  /** Name of a Lucide icon. */
  icon: z
    .string()
    .max(40)
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
    .nullable(),
  isActive: z.boolean(),
  requiresReview: z.boolean(),
  /** Only from this price (USD cents). null: always. */
  reviewAbovePriceMinor: price.nullable(),
  /** Highest accepted price (USD cents). null: no limit. */
  maxPriceMinor: price.min(1).nullable(),
  listingTtlDays: z.number().int().min(1).max(365),
};

export const CreateCategoryBodySchema = z
  .strictObject({
    slug: SlugSchema,
    names: categoryFields.names,
    parentId: categoryFields.parentId.default(null),
    icon: categoryFields.icon.default(null),
    isActive: categoryFields.isActive.default(true),
    requiresReview: categoryFields.requiresReview.default(false),
    reviewAbovePriceMinor: categoryFields.reviewAbovePriceMinor.default(null),
    maxPriceMinor: categoryFields.maxPriceMinor.default(null),
    listingTtlDays: categoryFields.listingTtlDays.default(30),
  })
  .meta({ id: 'CreateCategoryBody' });
export type CreateCategoryBody = z.infer<typeof CreateCategoryBodySchema>;

export const UpdateCategoryBodySchema = z
  .strictObject(categoryFields)
  .partial()
  .refine(...notEmpty)
  .meta({ id: 'UpdateCategoryBody' });
export type UpdateCategoryBody = z.infer<typeof UpdateCategoryBodySchema>;

const orderedIds = z
  .array(z.uuid())
  .min(1)
  .max(500)
  .refine((ids) => new Set(ids).size === ids.length, { error: 'must not repeat an ID' });

export const OrderCategoriesBodySchema = z
  .strictObject({ parentId: z.uuid().nullable(), ids: orderedIds })
  .meta({ id: 'OrderCategoriesBody' });
export type OrderCategoriesBody = z.infer<typeof OrderCategoriesBodySchema>;

export const OrderAttributesBodySchema = z
  .strictObject({ ids: orderedIds })
  .meta({ id: 'OrderAttributesBody' });
export type OrderAttributesBody = z.infer<typeof OrderAttributesBodySchema>;

export const AdminCategorySchema = z
  .object({
    id: z.uuid(),
    slug: z.string(),
    ...categoryFields,
    names: storedNames,
    icon: z.string().nullable(),
    reviewAbovePriceMinor: z.number().int().nullable(),
    maxPriceMinor: z.number().int().nullable(),
    listingTtlDays: z.number().int(),
    listings: z.object({ total: z.number().int(), active: z.number().int() }),
    /** In the order of the posting form. */
    attributes: z.array(AdminAttributeSchema),
  })
  .meta({ id: 'AdminCategory' });
export type AdminCategory = z.infer<typeof AdminCategorySchema>;

/** Flat, siblings in display order. Inactive ones too. */
export const AdminCategoriesSchema = z
  .object({ categories: z.array(AdminCategorySchema) })
  .meta({ id: 'AdminCategories' });
export type AdminCategories = z.infer<typeof AdminCategoriesSchema>;

// ── Places ───────────────────────────────────────────────────────────────────

const PlaceNamesSchema = z.strictObject({ so: text(80), en: text(80), ar: text(80) });
/** An area's centre, never somebody's position (blueprint §1.5). */
const CenterInputSchema = z
  .strictObject({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) })
  .nullable();

export const CreateRegionBodySchema = z
  .strictObject({ slug: SlugSchema, names: PlaceNamesSchema })
  .meta({ id: 'CreateRegionBody' });
export type CreateRegionBody = z.infer<typeof CreateRegionBodySchema>;

export const UpdateRegionBodySchema = z
  .strictObject({ names: PlaceNamesSchema })
  .meta({ id: 'UpdateRegionBody' });
export type UpdateRegionBody = z.infer<typeof UpdateRegionBodySchema>;

const cityFields = {
  regionId: z.uuid(),
  names: PlaceNamesSchema,
  center: CenterInputSchema,
  /** Sellers can post here. */
  isLaunchCity: z.boolean(),
};
export const CreateCityBodySchema = z
  .strictObject({
    ...cityFields,
    slug: SlugSchema,
    center: CenterInputSchema.default(null),
    isLaunchCity: cityFields.isLaunchCity.default(false),
  })
  .meta({ id: 'CreateCityBody' });
export type CreateCityBody = z.infer<typeof CreateCityBodySchema>;

export const UpdateCityBodySchema = z
  .strictObject(cityFields)
  .partial()
  .refine(...notEmpty)
  .meta({ id: 'UpdateCityBody' });
export type UpdateCityBody = z.infer<typeof UpdateCityBodySchema>;

export const CreateDistrictBodySchema = z
  .strictObject({
    cityId: z.uuid(),
    slug: SlugSchema,
    names: PlaceNamesSchema,
    center: CenterInputSchema.default(null),
  })
  .meta({ id: 'CreateDistrictBody' });
export type CreateDistrictBody = z.infer<typeof CreateDistrictBodySchema>;

export const UpdateDistrictBodySchema = z
  .strictObject({ names: PlaceNamesSchema, center: CenterInputSchema })
  .partial()
  .refine(...notEmpty)
  .meta({ id: 'UpdateDistrictBody' });
export type UpdateDistrictBody = z.infer<typeof UpdateDistrictBodySchema>;

const placeNames = z.object({ so: z.string(), en: z.string(), ar: z.string() });
const center = z.object({ lat: z.number(), lng: z.number() }).nullable();

export const AdminDistrictSchema = z
  .object({
    id: z.uuid(),
    cityId: z.uuid(),
    slug: z.string(),
    names: placeNames,
    center,
    /** All of them, also deleted ones: they keep the place from being deleted. */
    listings: z.number().int(),
  })
  .meta({ id: 'AdminDistrict' });
export type AdminDistrict = z.infer<typeof AdminDistrictSchema>;

export const AdminCitySchema = z
  .object({
    id: z.uuid(),
    regionId: z.uuid(),
    slug: z.string(),
    names: placeNames,
    center,
    isLaunchCity: z.boolean(),
    listings: z.number().int(),
    districts: z.array(AdminDistrictSchema),
  })
  .meta({ id: 'AdminCity' });
export type AdminCity = z.infer<typeof AdminCitySchema>;

export const AdminRegionSchema = z
  .object({
    id: z.uuid(),
    slug: z.string(),
    names: placeNames,
    cities: z.array(AdminCitySchema),
  })
  .meta({ id: 'AdminRegion' });
export type AdminRegion = z.infer<typeof AdminRegionSchema>;

/** In order of the Somali names. */
export const AdminLocationsSchema = z
  .object({ regions: z.array(AdminRegionSchema) })
  .meta({ id: 'AdminLocations' });
export type AdminLocations = z.infer<typeof AdminLocationsSchema>;
