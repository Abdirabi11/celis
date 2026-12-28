import { z } from 'zod';

import { LocaleSchema } from '../auth.js';

import { AttributeSchemaSchema } from './attribute-schema.js';

/**
 * Query of the public reference endpoints. A missing or unsupported locale
 * means Somali: these lists are needed before the app knows anything else, so
 * they never fail over a language code. The response says which one was used.
 */
export const ReferenceQuerySchema = z.object({ locale: LocaleSchema.default('so').catch('so') });
export type ReferenceQuery = z.infer<typeof ReferenceQuerySchema>;

export const CategorySchema = z
  .object({
    id: z.uuid(),
    slug: z.string(),
    /** In the response's locale; Somali where a translation is missing. */
    name: z.string(),
    icon: z.string().nullable(),
    sortOrder: z.number().int(),
    /** Highest accepted price, in USD minor units (cents). null = no limit. */
    maxPriceMinor: z.number().int().nonnegative().nullable(),
    listingTtlDays: z.number().int().positive(),
    attributes: z.array(AttributeSchemaSchema),
    /** Empty for a leaf. Listings go into leaves only. */
    get children(): z.ZodArray<typeof CategorySchema> {
      return z.array(CategorySchema);
    },
  })
  .meta({ id: 'Category' });
export type Category = z.infer<typeof CategorySchema>;

/** GET /v1/categories */
export const CategoriesResponseSchema = z
  .object({ locale: LocaleSchema, categories: z.array(CategorySchema) })
  .meta({ id: 'CategoriesResponse' });
export type CategoriesResponse = z.infer<typeof CategoriesResponseSchema>;
