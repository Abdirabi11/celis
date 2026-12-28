import {
  walkCategories,
  type CategoriesFile,
  type CategoryAttributeSeed,
  type Localized as LocalizedLabel,
} from './data.js';

import type { Db } from './types.js';

const LOCALES = ['so', 'en', 'ar'] as const;

function labelsFor(label: string | LocalizedLabel): LocalizedLabel {
  return typeof label === 'string' ? { so: label, en: label, ar: label } : label;
}

async function upsertAttributeLabels(
  db: Db,
  entityType: 'attribute' | 'option',
  entityId: string,
  labels: LocalizedLabel,
): Promise<void> {
  for (const locale of LOCALES) {
    await db.attributeTranslation.upsert({
      where: { entityType_entityId_locale: { entityType, entityId, locale } },
      create: { entityType, entityId, locale, label: labels[locale] },
      update: { label: labels[locale] },
    });
  }
}

async function seedAttribute(
  db: Db,
  categoryId: string,
  attr: CategoryAttributeSeed,
  index: number,
): Promise<void> {
  const fields = {
    type: attr.type,
    isRequired: attr.required,
    isFilterable: attr.filterable,
    unit: attr.unit ?? null,
    sortOrder: index * 10,
    // Prisma needs JSON input; the schema already guarantees a JSON object.
    validation: (attr.validation ?? undefined) as object | undefined,
  };
  const { id: attributeId } = await db.categoryAttribute.upsert({
    where: { categoryId_key: { categoryId, key: attr.key } },
    create: { categoryId, key: attr.key, ...fields },
    update: fields,
    select: { id: true },
  });
  await upsertAttributeLabels(db, 'attribute', attributeId, attr.label);

  for (const [optionIndex, option] of (attr.options ?? []).entries()) {
    const { id: optionId } = await db.categoryAttributeOption.upsert({
      where: { attributeId_valueKey: { attributeId, valueKey: option.key } },
      create: { attributeId, valueKey: option.key, sortOrder: optionIndex * 10 },
      update: { sortOrder: optionIndex * 10 },
      select: { id: true },
    });
    await upsertAttributeLabels(db, 'option', optionId, labelsFor(option.label));
  }
}

/**
 * Upserts the category tree by slug (parents first), with translations,
 * attributes, options and attribute/option labels.
 */
export async function seedCategories(db: Db, file: CategoriesFile): Promise<void> {
  const idsBySlug = new Map<string, string>();

  for (const { node, parent, index } of walkCategories(file.categories)) {
    const parentId = parent === null ? null : idsBySlug.get(parent.slug);
    if (parentId === undefined) throw new Error(`Parent of ${node.slug} was not seeded`);

    const fields = {
      parentId,
      icon: node.icon ?? null,
      sortOrder: index * 10,
      isActive: true,
      requiresReview: node.requiresReview ?? false,
      reviewAbovePriceMinor:
        node.reviewAbovePriceMinor === undefined ? null : BigInt(node.reviewAbovePriceMinor),
      maxPriceMinor: node.maxPriceMinor === undefined ? null : BigInt(node.maxPriceMinor),
      listingTtlDays: node.listingTtlDays ?? file.defaults.listingTtlDays,
    };
    const { id } = await db.category.upsert({
      where: { slug: node.slug },
      create: { slug: node.slug, ...fields },
      update: fields,
      select: { id: true },
    });
    idsBySlug.set(node.slug, id);

    for (const locale of LOCALES) {
      await db.categoryTranslation.upsert({
        where: { categoryId_locale: { categoryId: id, locale } },
        create: { categoryId: id, locale, name: node.name[locale] },
        update: { name: node.name[locale] },
      });
    }

    for (const [attrIndex, attr] of (node.attributes ?? []).entries()) {
      await seedAttribute(db, id, attr, attrIndex);
    }
  }
}
