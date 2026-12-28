import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { z } from 'zod';

const slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'slug must be kebab-case');
const key = z.string().regex(/^[a-z0-9]+(?:_[a-z0-9]+)*$/, 'key must be snake_case');

/** A name in every supported locale (so, en, ar). */
export const localizedSchema = z.strictObject({
  so: z.string().trim().min(1),
  en: z.string().trim().min(1),
  ar: z.string().trim().min(1),
});
export type Localized = z.infer<typeof localizedSchema>;

// ── Locations ──

const districtSchema = z.strictObject({
  slug,
  name: localizedSchema,
  centroidLat: z.number().min(-90).max(90).optional(),
  centroidLng: z.number().min(-180).max(180).optional(),
  needsReview: z.boolean().optional(),
});

const citySchema = z.strictObject({
  slug,
  name: localizedSchema,
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  isLaunchCity: z.boolean(),
  districts: z.array(districtSchema).min(1),
});

const regionSchema = z.strictObject({
  slug,
  countryCode: z.string().regex(/^[A-Z]{2}$/),
  name: localizedSchema,
  cities: z.array(citySchema).min(1),
});

export const locationsFileSchema = z.object({
  regions: z.array(regionSchema).min(1),
});
export type LocationsFile = z.infer<typeof locationsFileSchema>;

// ── Categories ──

const optionSchema = z.strictObject({
  key: z.string().regex(/^[a-z0-9_]+$/),
  /** One string = the same label in every locale (brand names, sizes). */
  label: z.union([z.string().trim().min(1), localizedSchema]),
});

const attributeSchema = z
  .strictObject({
    key,
    type: z.enum(['enum', 'multi_enum', 'int', 'decimal', 'bool', 'text']),
    required: z.boolean(),
    filterable: z.boolean(),
    unit: z.string().min(1).optional(),
    validation: z.record(z.string(), z.unknown()).optional(),
    label: localizedSchema,
    options: z.array(optionSchema).optional(),
  })
  .superRefine((attr, ctx) => {
    const isEnum = attr.type === 'enum' || attr.type === 'multi_enum';
    if (isEnum && (attr.options === undefined || attr.options.length === 0)) {
      ctx.addIssue({ code: 'custom', message: `${attr.key}: enum attributes need options` });
    }
    if (!isEnum && attr.options !== undefined) {
      ctx.addIssue({ code: 'custom', message: `${attr.key}: only enum attributes take options` });
    }
  });

export interface CategoryNode {
  slug: string;
  icon?: string | undefined;
  name: Localized;
  requiresReview?: boolean | undefined;
  reviewAbovePriceMinor?: number | undefined;
  maxPriceMinor?: number | undefined;
  listingTtlDays?: number | undefined;
  attributes?: z.infer<typeof attributeSchema>[] | undefined;
  children?: CategoryNode[] | undefined;
}

const categorySchema: z.ZodType<CategoryNode> = z.lazy(() =>
  z.strictObject({
    slug,
    icon: z.string().min(1).optional(),
    name: localizedSchema,
    requiresReview: z.boolean().optional(),
    reviewAbovePriceMinor: z.number().int().nonnegative().optional(),
    maxPriceMinor: z.number().int().nonnegative().optional(),
    listingTtlDays: z.number().int().positive().optional(),
    attributes: z.array(attributeSchema).optional(),
    children: z.array(categorySchema).optional(),
  }),
);

export const categoriesFileSchema = z.object({
  defaults: z.strictObject({ listingTtlDays: z.number().int().positive() }),
  categories: z.array(categorySchema).min(1),
});
export type CategoriesFile = z.infer<typeof categoriesFileSchema>;
export type CategoryAttributeSeed = z.infer<typeof attributeSchema>;

// ── Banned terms ──

export const bannedTermsFileSchema = z.object({
  terms: z
    .array(
      z.strictObject({
        locale: z.enum(['so', 'en', 'ar']),
        pattern: z.string().trim().min(2),
        action: z.enum(['block', 'review']),
        group: z.string().min(1),
        needsLocalReview: z.boolean().optional(),
        note: z.string().optional(),
      }),
    )
    .min(1),
});
export type BannedTermsFile = z.infer<typeof bannedTermsFileSchema>;

export interface SeedData {
  locations: LocationsFile;
  categories: CategoriesFile;
  bannedTerms: BannedTermsFile;
}

function readJson(dir: string, file: string): unknown {
  return JSON.parse(readFileSync(join(dir, file), 'utf8'));
}

/** Walks a category tree depth-first (parents before children). */
export function* walkCategories(
  nodes: readonly CategoryNode[],
  parent: CategoryNode | null = null,
): Generator<{ node: CategoryNode; parent: CategoryNode | null; index: number }> {
  for (const [index, node] of nodes.entries()) {
    yield { node, parent, index };
    if (node.children) yield* walkCategories(node.children, node);
  }
}

function assertUnique(values: readonly string[], what: string): void {
  const seen = new Set<string>();
  for (const value of values) {
    if (seen.has(value)) throw new Error(`Duplicate ${what}: ${value}`);
    seen.add(value);
  }
}

/** Cross-row rules that a per-row schema cannot check. */
export function assertSeedInvariants(data: SeedData): void {
  const regions = data.locations.regions;
  const cities = regions.flatMap((r) => r.cities);
  assertUnique(
    regions.map((r) => r.slug),
    'region slug',
  );
  assertUnique(
    cities.map((c) => c.slug),
    'city slug',
  );
  for (const city of cities) {
    assertUnique(
      city.districts.map((d) => d.slug),
      `district slug in ${city.slug}`,
    );
  }
  const launch = cities.filter((c) => c.isLaunchCity).map((c) => c.slug);
  if (launch.length !== 1 || launch[0] !== 'mogadishu') {
    throw new Error(`Exactly one launch city (mogadishu) expected, got: ${launch.join(', ')}`);
  }

  const categories = [...walkCategories(data.categories.categories)].map((c) => c.node);
  assertUnique(
    categories.map((c) => c.slug),
    'category slug',
  );
  for (const category of categories) {
    const attrs = category.attributes ?? [];
    assertUnique(
      attrs.map((a) => a.key),
      `attribute key in ${category.slug}`,
    );
    for (const attr of attrs) {
      assertUnique(
        (attr.options ?? []).map((o) => o.key),
        `option key in ${category.slug}.${attr.key}`,
      );
    }
  }

  assertUnique(
    data.bannedTerms.terms.map((t) => `${t.locale}:${normalizeTerm(t.pattern)}`),
    'banned term',
  );
}

/** Banned-term patterns are stored NFC-normalised and lower-cased. */
export function normalizeTerm(pattern: string): string {
  return pattern.normalize('NFC').trim().toLocaleLowerCase('en');
}

/** Reads, validates and cross-checks the JSON files in prisma/seed-data. */
export function loadSeedData(dir: string): SeedData {
  const data: SeedData = {
    locations: locationsFileSchema.parse(readJson(dir, 'locations.json')),
    categories: categoriesFileSchema.parse(readJson(dir, 'categories.json')),
    bannedTerms: bannedTermsFileSchema.parse(readJson(dir, 'banned-terms.json')),
  };
  assertSeedInvariants(data);
  return data;
}
