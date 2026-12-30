import {
  containsContactInfo,
  LISTING_RULES,
  PRICE_FREE_MESSAGE,
  stripContactInfo,
  textLength,
  validateAttributes,
} from '@celis/contracts';
import type { AttributeSchema, AttributeValues, ValidationIssue } from '@celis/contracts';

import { isPriceInBounds } from '../../categories/index.js';

import type { ListingCategory } from '../../categories/index.js';

const issue = (path: string, message: string, code = 'custom'): ValidationIssue => ({
  path,
  message,
  code,
});

/** Removes contact details. The rest must still be long enough to be a listing. */
export function sanitizeText<
  T extends { title?: string; description?: string; landmarkText?: string | null },
>(input: T): { text: T; removed: boolean; issues: ValidationIssue[] } {
  const text = { ...input };
  const issues: ValidationIssue[] = [];
  let removed = false;
  const strip = (value: string): string => {
    const result = stripContactInfo(value);
    if (result.found.length > 0) removed = true;
    return result.text;
  };
  if (text.title !== undefined) {
    text.title = strip(text.title);
    if (textLength(text.title) < LISTING_RULES.titleMin) {
      issues.push(issue('title', 'is too short without the contact details', 'too_short'));
    }
  }
  if (text.description !== undefined) {
    text.description = strip(text.description);
    if (textLength(text.description) < LISTING_RULES.descriptionMin) {
      issues.push(issue('description', 'is too short without the contact details', 'too_short'));
    }
  }
  if (text.landmarkText) text.landmarkText = strip(text.landmarkText) || null;
  return { text, removed, issues };
}

/** Everything that depends on the category: leaf, attributes, price bounds. */
export function checkAgainstCategory(
  category: ListingCategory | null,
  listing: { attributes: unknown; priceMinor: bigint; isFree: boolean },
): { attributes: AttributeValues; issues: ValidationIssue[] } {
  if (!category?.rules.acceptsListings) {
    return {
      attributes: {},
      issues: [issue('categoryId', 'is not a category that takes listings')],
    };
  }
  const issues: ValidationIssue[] = [];
  if (listing.isFree !== (listing.priceMinor === 0n)) {
    issues.push(issue('priceMinor', PRICE_FREE_MESSAGE));
  } else if (!isPriceInBounds(category.rules, listing.priceMinor)) {
    issues.push(issue('priceMinor', 'is outside the range of this category'));
  }
  const result = validateAttributes(category.attributes, listing.attributes);
  if (!result.ok) {
    issues.push(
      ...result.issues.map((found) => ({
        ...found,
        path: found.path === '' ? 'attributes' : `attributes.${found.path}`,
      })),
    );
    return { attributes: {}, issues };
  }
  for (const [key, value] of Object.entries(result.value)) {
    if (typeof value === 'string' && containsContactInfo(value)) {
      issues.push(issue(`attributes.${key}`, 'must not contain contact details'));
    }
  }
  return { attributes: result.value, issues };
}

/** What of a stored listing the seller changes now. The rest was right when it was saved. */
export interface ChangedParts {
  category: boolean;
  attributes: boolean;
  price: boolean;
}

/**
 * For listings that exist already. Admins change categories at any time, and that must
 * not get in the way of a seller who only lowers the price: only what changes is checked.
 */
export function checkChanges(
  category: ListingCategory | null,
  listing: Parameters<typeof checkAgainstCategory>[1],
  changed: ChangedParts,
): { attributes: AttributeValues; issues: ValidationIssue[] } {
  if (!category || changed.category) return checkAgainstCategory(category, listing);
  const checked = checkAgainstCategory(
    { ...category, rules: { ...category.rules, acceptsListings: true } },
    listing,
  );
  return {
    attributes: changed.attributes ? checked.attributes : (listing.attributes as AttributeValues),
    issues: checked.issues.filter(({ path }) =>
      path.startsWith('attributes') ? changed.attributes : changed.price,
    ),
  };
}

/** Without values of attributes that were removed: the form does not show them any more. */
export function currentValues(schema: readonly AttributeSchema[], stored: unknown): unknown {
  if (typeof stored !== 'object' || stored === null || Array.isArray(stored)) return stored;
  const known = new Set(schema.map((attribute) => attribute.key));
  return Object.fromEntries(Object.entries(stored).filter(([key]) => known.has(key)));
}

/** All words of a listing, for the banned-term check. Newlines keep the fields apart. */
export function searchableText(listing: {
  title: string;
  description: string;
  landmarkText: string | null;
  attributes: unknown;
}): string {
  const values = Object.values(listing.attributes ?? {}).filter((v) => typeof v === 'string');
  return [listing.title, listing.description, listing.landmarkText ?? '', ...values].join(' \n; ');
}
