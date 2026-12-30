import type { AdminAttribute, AdminCategory, LocalizedNames } from '@celis/contracts';

import { localized } from './localized.js';

import type { Tx } from './catalog-edit.js';

/** Everything about these categories (all by default), in every language. */
export async function readCategories(
  db: Pick<Tx, 'category' | 'attributeTranslation' | 'listing'>,
  id?: string,
): Promise<AdminCategory[]> {
  const rows = await db.category.findMany({
    ...(id === undefined ? {} : { where: { id } }),
    orderBy: [{ sortOrder: 'asc' }, { slug: 'asc' }],
    include: {
      translations: true,
      attributes: {
        orderBy: [{ sortOrder: 'asc' }, { key: 'asc' }],
        include: { options: { orderBy: [{ sortOrder: 'asc' }, { valueKey: 'asc' }] } },
      },
    },
  });
  const attributes = rows.flatMap((row) => row.attributes);
  const [translations, counts] = await Promise.all([
    db.attributeTranslation.findMany({
      where: {
        entityId: {
          in: attributes.flatMap(({ id: own, options }) => [own, ...options.map((o) => o.id)]),
        },
      },
    }),
    db.listing.groupBy({
      by: ['categoryId', 'status'],
      _count: true,
      ...(id === undefined ? {} : { where: { categoryId: id } }),
    }),
  ]);
  const labels = new Map<string, { locale: string; name: string }[]>();
  for (const { entityId, locale, label } of translations) {
    labels.set(entityId, [...(labels.get(entityId) ?? []), { locale, name: label }]);
  }
  const labelsOf = (entityId: string, fallback: string): LocalizedNames =>
    localized(labels.get(entityId) ?? [], fallback);

  return rows.map((row) => {
    const own = counts.filter((count) => count.categoryId === row.id);
    return {
      id: row.id,
      parentId: row.parentId,
      slug: row.slug,
      names: localized(row.translations, row.slug),
      icon: row.icon,
      isActive: row.isActive,
      requiresReview: row.requiresReview,
      reviewAbovePriceMinor: toNumber(row.reviewAbovePriceMinor),
      maxPriceMinor: toNumber(row.maxPriceMinor),
      listingTtlDays: row.listingTtlDays,
      listings: {
        total: own.reduce((sum, count) => sum + count._count, 0),
        active: own.find((count) => count.status === 'active')?._count ?? 0,
      },
      attributes: row.attributes.map((attribute): AdminAttribute => ({
        id: attribute.id,
        categoryId: row.id,
        key: attribute.key,
        type: attribute.type,
        labels: labelsOf(attribute.id, attribute.key),
        required: attribute.isRequired,
        filterable: attribute.isFilterable,
        unit: attribute.unit,
        validation: (attribute.validation ?? {}) as AdminAttribute['validation'],
        options: attribute.options.map((option) => ({
          value: option.valueKey,
          labels: labelsOf(option.id, option.valueKey),
        })),
      })),
    };
  });
}

const toNumber = (value: bigint | null) => (value === null ? null : Number(value));
