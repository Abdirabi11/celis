import type { CelisClient } from '@celis/api-client';
import type { AdminLocale } from '@celis/i18n/admin';

import type { ReviewView } from '@/lib/review';

import { getReference, namesOf } from './reference';

/** A listing for review, with names in place of IDs. */
export async function loadReview(
  api: CelisClient,
  id: string,
  locale: AdminLocale,
): Promise<ReviewView> {
  const [review, reference] = await Promise.all([
    api.request('GET /v1/admin/listings/{id}', { path: { id } }),
    getReference(api, locale),
  ]);
  const { category, city, district, attributes } = review.listing;
  const known = reference.attributes[category.id] ?? [];
  return {
    ...(review as Omit<ReviewView, 'names'>),
    names: {
      category: namesOf(reference.categories)[category.id] ?? category.slug,
      city: namesOf(reference.cities)[city.id] ?? city.slug,
      district: district && (namesOf(reference.districts)[district.id] ?? district.slug),
      attributes: Object.entries(attributes).map(([key, value]) => {
        const schema = known.find((attribute) => attribute.key === key);
        const options = schema && 'options' in schema ? schema.options : [];
        const text = [value]
          .flat()
          .map((item) => options.find((option) => option.value === item)?.label ?? String(item))
          .join(', ');
        return {
          key,
          label: schema?.label ?? key,
          // Options have the unit in their label: "128 GB".
          text: schema?.unit && options.length === 0 ? `${text} ${schema.unit}` : text,
        };
      }),
    },
  };
}
