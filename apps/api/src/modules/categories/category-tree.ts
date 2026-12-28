import { ATTRIBUTE_RULES } from '@celis/contracts';
import type { ApiLocale, AttributeSchema, Category } from '@celis/contracts';

import type { AttributeType } from '../../generated/prisma/client.js';
import type { z } from 'zod';

export interface AttributeRow {
  id: string;
  key: string;
  type: AttributeType;
  isRequired: boolean;
  isFilterable: boolean;
  unit: string | null;
  sortOrder: number;
  validation: unknown;
  options: { id: string; valueKey: string }[];
}

export interface CategoryRow {
  id: string;
  parentId: string | null;
  slug: string;
  icon: string | null;
  sortOrder: number;
  maxPriceMinor: bigint | null;
  listingTtlDays: number;
  translations: { locale: ApiLocale; name: string }[];
  attributes: AttributeRow[];
}

/** entityId → locale → label, for attributes and options. */
export type LabelIndex = ReadonlyMap<string, Partial<Record<ApiLocale, string>>>;

/** The wanted language, else Somali (the default language), else undefined. */
export function pickLocale(
  values: Partial<Record<ApiLocale, string>> | undefined,
  locale: ApiLocale,
): string | undefined {
  return values?.[locale] ?? values?.so;
}

/**
 * Turns a database row into the shared attribute schema. Rules this version
 * does not understand are dropped and reported, so one bad row cannot take the
 * whole category list down.
 */
export function toAttributeSchema(
  row: AttributeRow,
  labels: LabelIndex,
  locale: ApiLocale,
  onBadRules: (attributeId: string) => void,
): AttributeSchema {
  const base = {
    key: row.key,
    label: pickLocale(labels.get(row.id), locale) ?? row.key,
    required: row.isRequired,
    filterable: row.isFilterable,
    unit: row.unit,
    sortOrder: row.sortOrder,
  };
  const options = () =>
    row.options.map((option) => ({
      value: option.valueKey,
      label: pickLocale(labels.get(option.id), locale) ?? option.valueKey,
    }));
  function rules<T extends object>(schema: z.ZodType<T>): T | Record<string, never> {
    const parsed = schema.safeParse(row.validation ?? {});
    if (parsed.success) return parsed.data;
    onBadRules(row.id);
    return {};
  }
  switch (row.type) {
    case 'enum':
    case 'multi_enum':
      rules(ATTRIBUTE_RULES[row.type]);
      return { ...base, type: row.type, options: options() };
    case 'int':
    case 'decimal':
      return { ...base, type: row.type, validation: rules(ATTRIBUTE_RULES[row.type]) };
    case 'bool':
      return { ...base, type: row.type, validation: rules(ATTRIBUTE_RULES.bool) };
    case 'text':
      return { ...base, type: row.type, validation: rules(ATTRIBUTE_RULES.text) };
  }
}

/**
 * Builds the tree from active rows already in display order. Rows under an
 * inactive parent are not reachable from a root, so they drop out.
 */
export function buildCategoryTree(
  rows: readonly CategoryRow[],
  labels: LabelIndex,
  locale: ApiLocale,
  onBadRules: (attributeId: string) => void,
): Category[] {
  const byParent = new Map<string | null, CategoryRow[]>();
  for (const row of rows) {
    const siblings = byParent.get(row.parentId);
    if (siblings) siblings.push(row);
    else byParent.set(row.parentId, [row]);
  }
  const childrenOf = (parentId: string | null): Category[] =>
    (byParent.get(parentId) ?? []).map((row) => ({
      id: row.id,
      slug: row.slug,
      name:
        pickLocale(Object.fromEntries(row.translations.map((t) => [t.locale, t.name])), locale) ??
        row.slug,
      icon: row.icon,
      sortOrder: row.sortOrder,
      // JSON numbers are exact up to 2^53; no real price limit is near that.
      maxPriceMinor:
        row.maxPriceMinor === null
          ? null
          : Math.min(Number(row.maxPriceMinor), Number.MAX_SAFE_INTEGER),
      listingTtlDays: row.listingTtlDays,
      attributes: row.attributes.map((attribute) =>
        toAttributeSchema(attribute, labels, locale, onBadRules),
      ),
      children: childrenOf(row.id),
    }));
  return childrenOf(null);
}
