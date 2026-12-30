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

async function addAttributeLabels(
  db: Db,
  entityType: 'attribute' | 'option',
  entityId: string,
  labels: LocalizedLabel,
): Promise<void> {
  await db.attributeTranslation.createMany({
    data: LOCALES.map((locale) => ({ entityType, entityId, locale, label: labels[locale] })),
  });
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
  const { id: attributeId } = await db.categoryAttribute.create({
    data: { categoryId, key: attr.key, ...fields },
    select: { id: true },
  });
  await addAttributeLabels(db, 'attribute', attributeId, attr.label);

  for (const [optionIndex, option] of (attr.options ?? []).entries()) {
    const { id: optionId } = await db.categoryAttributeOption.create({
      data: { attributeId, valueKey: option.key, sortOrder: optionIndex * 10 },
      select: { id: true },
    });
    await addAttributeLabels(db, 'option', optionId, labelsFor(option.label));
  }
}

/**
 * Adds missing categories by slug (parents first), with translations, attributes,
 * options and their labels. Existing ones stay as they are, attributes included:
 * admins edit them in the panel.
 */
export async function seedCategories(db: Db, file: CategoriesFile): Promise<void> {
  const idsBySlug = new Map<string, string>();

  for (const { node, parent, index } of walkCategories(file.categories)) {
    const parentId = parent === null ? null : idsBySlug.get(parent.slug);
    if (parentId === undefined) throw new Error(`Parent of ${node.slug} was not seeded`);

    const existing = await db.category.findUnique({
      where: { slug: node.slug },
      select: { id: true },
    });
    if (existing) {
      idsBySlug.set(node.slug, existing.id);
      continue;
    }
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
    const { id } = await db.category.create({
      data: { slug: node.slug, ...fields },
      select: { id: true },
    });
    idsBySlug.set(node.slug, id);

    await db.categoryTranslation.createMany({
      data: LOCALES.map((locale) => ({ categoryId: id, locale, name: node.name[locale] })),
    });

    for (const [attrIndex, attr] of (node.attributes ?? []).entries()) {
      await seedAttribute(db, id, attr, attrIndex);
    }
  }
}
