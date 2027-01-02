import type { AttributeSchema } from '@celis/contracts';
import { validateAttributes } from '@celis/contracts/attributes';
import type { AttributeIssue } from '@celis/contracts/attributes';
import { containsContactInfo, stripContactInfo } from '@celis/contracts/contact-info';
import { CreateListingBodySchema, LISTING_RULES, textLength } from '@celis/contracts/listings';
import type { CreateListingBody, ListingCondition } from '@celis/contracts/listings';

import type { SellCatalog, SellCategory } from './catalog.js';

/** What the seller typed. Numbers stay text until they are checked. */
export interface SellForm {
  categoryId: string;
  title: string;
  description: string;
  /** Text and numbers as typed, options by value, yes/no as boolean. */
  attributes: Record<string, string | string[] | boolean>;
  price: string;
  isFree: boolean;
  isNegotiable: boolean;
  condition: ListingCondition | '';
  cityId: string;
  districtId: string;
  /** The landmark is sent only when the seller wants to show one (blueprint §1.5). */
  showsLandmark: boolean;
  landmark: string;
  call: boolean;
  whatsapp: boolean;
}

export const EMPTY_FORM: SellForm = {
  categoryId: '',
  title: '',
  description: '',
  attributes: {},
  price: '',
  isFree: false,
  isNegotiable: false,
  condition: '',
  cityId: '',
  districtId: '',
  showsLandmark: false,
  landmark: '',
  call: true,
  whatsapp: true,
};

/** A listing as POST /v1/listings takes it. */
export type ListingBody = CreateListingBody;

export type Field =
  | 'photos'
  | 'category'
  | 'title'
  | 'description'
  | 'price'
  | 'condition'
  | 'city'
  | 'district'
  | 'landmark'
  | 'contact'
  | `attributes.${string}`;

/** Each has a text in the section `sell.problems`. */
export type ProblemRule =
  | 'needed'
  | 'photosNeeded'
  | 'photosFailed'
  | 'ownPhoto'
  | 'choose'
  | 'chooseCategory'
  | 'length'
  | 'caps'
  | 'phone'
  | 'shortWithoutContact'
  | 'noContact'
  | 'number'
  | 'wholeNumber'
  | 'min'
  | 'max'
  | 'minLength'
  | 'maxLength'
  | 'mustBeYes'
  | 'mustBeNo'
  | 'price'
  | 'maxPrice'
  | 'contactWay'
  | 'unavailable'
  | 'check';

export interface Problem {
  field: Field;
  rule: ProblemRule;
  /** For the text: limits, or a price in cents. */
  min?: number;
  max?: number;
}

/** Arabic and Persian digits and signs → Latin ones. */
const latinDigits = (text: string) =>
  text
    .replace(/[\u0660-\u0669\u06F0-\u06F9]/g, (digit) => String((digit.codePointAt(0) ?? 0) & 0xf))
    .replace(/\u066B/g, '.')
    .replace(/\u066C/g, ',');

/** "1,250.50" → 125050 cents. null: not an amount. */
export function parsePrice(text: string): number | null {
  const typed = latinDigits(text).replace(/[\s$]/g, '');
  const grouped = /^\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?$/.test(typed);
  const amount = grouped ? typed.replace(/,/g, '') : typed.replace(',', '.');
  const parts = /^(\d{1,12})(?:\.(\d{1,2}))?$/.exec(amount);
  // Not multiplied: 19.99 * 100 is 1998.9999999999998.
  return parts ? Number(`${parts[1] ?? ''}${(parts[2] ?? '').padEnd(2, '0')}`) : null;
}

/** 125050 → "1250.50", to be typed over. */
export const priceText = (minor: number): string =>
  minor % 100 === 0 ? String(minor / 100) : (minor / 100).toFixed(2);

function attributeValues(category: SellCategory, form: SellForm): Record<string, unknown> {
  return Object.fromEntries(
    category.attributes.flatMap(({ key, type }): [string, unknown][] => {
      const typed = form.attributes[key];
      if (typed === undefined || typed === '') return [];
      if ((type !== 'int' && type !== 'decimal') || typeof typed !== 'string') {
        return [[key, typed]];
      }
      const text = latinDigits(typed).trim().replace(',', '.');
      // What is no number stays text, and the check says so.
      return text === '' ? [] : [[key, /^-?\d+(\.\d+)?$/.test(text) ? Number(text) : text]];
    }),
  );
}

export interface Checked {
  /** null while something is wrong. Without photos: they are checked by themselves. */
  body: ListingBody | null;
  problems: Problem[];
}

const FIELD_OF: Record<string, Field> = {
  categoryId: 'category',
  title: 'title',
  description: 'description',
  priceMinor: 'price',
  isFree: 'price',
  isNegotiable: 'price',
  condition: 'condition',
  cityId: 'city',
  districtId: 'district',
  landmarkText: 'landmark',
  contactPrefs: 'contact',
  mediaIds: 'photos',
};

/**
 * The rules of the API, from the same schemas (blueprint §4.2).
 *
 * `before`: the listing that is online. The API checks only what a seller changes (ADR-0008), so that
 * a new rule of a category does not get in the way of a lower price.
 */
export function checkForm(
  form: SellForm,
  catalog: SellCatalog,
  before: ListingBody | null = null,
): Checked {
  const problems: Problem[] = [];
  const add = (field: Field, rule: ProblemRule, limits: { min?: number; max?: number } = {}) =>
    problems.push({ field, rule, ...limits });

  const category = catalog.category(form.categoryId);
  const isSameCategory = before?.categoryId === form.categoryId;
  if (!category && !isSameCategory) add('category', 'chooseCategory');
  const city = catalog.cities.find(({ id }) => id === form.cityId);
  const isSameCity = before?.cityId === form.cityId;
  if (!city && !isSameCity) add('city', 'choose');
  const district =
    city?.districts.find(({ id }) => id === form.districtId)?.id ??
    (isSameCity && before.districtId === form.districtId ? before.districtId : null);
  if (form.condition === '') add('condition', 'choose');

  const typedPrice = parsePrice(form.price);
  const isSamePrice = !before?.isFree && before?.priceMinor === typedPrice;
  if (!form.isFree && !isSamePrice) {
    const max = category?.maxPriceMinor ?? LISTING_RULES.maxPriceMinor;
    if (form.price.trim() === '') add('price', 'needed');
    else if (typedPrice === null || typedPrice === 0) add('price', 'price');
    else if (typedPrice > max) add('price', 'maxPrice', { max });
  }

  let attributes: Record<string, unknown> = {};
  const typed = category ? attributeValues(category, form) : {};
  if (before && isSameCategory && (!category || !hasChanged(category, before.attributes, typed))) {
    ({ attributes } = before);
  } else if (category) {
    const result = validateAttributes(category.attributes, typed);
    if (result.ok) attributes = result.value;
    else problems.push(...result.issues.map((issue) => attributeProblem(issue, category)));
    for (const [key, value] of Object.entries(attributes)) {
      if (typeof value === 'string' && containsContactInfo(value)) {
        add(`attributes.${key}`, 'noContact');
      }
    }
  }

  const { shape } = CreateListingBodySchema;
  const title = shape.title.safeParse(form.title);
  if (before?.title === form.title) {
    // As it was.
  } else if (form.title.trim() === '') add('title', 'needed');
  else if (!title.success) problems.push(textProblem('title', title.error.issues));
  else if (isTooShortWithoutContact(title.data, LISTING_RULES.titleMin)) {
    add('title', 'shortWithoutContact');
  }
  const description = shape.description.safeParse(form.description);
  if (before?.description === form.description) {
    // As it was.
  } else if (form.description.trim() === '') add('description', 'needed');
  else if (!description.success) {
    problems.push(textProblem('description', description.error.issues));
  } else if (isTooShortWithoutContact(description.data, LISTING_RULES.descriptionMin)) {
    add('description', 'shortWithoutContact');
  }
  if (form.showsLandmark && !shape.landmarkText.safeParse(form.landmark).success) {
    add('landmark', 'maxLength', { max: LISTING_RULES.landmarkMax });
  }
  if (!form.call && !form.whatsapp) add('contact', 'contactWay');
  if (problems.length > 0) return { body: null, problems };

  const landmark = form.showsLandmark ? form.landmark.trim() : '';
  // Texts as they were are not checked again, so a harmless one stands in for them.
  const old = {
    ...(before?.title === form.title ? { title: form.title } : {}),
    ...(before?.description === form.description ? { description: form.description } : {}),
  };
  const standIn = 'As it was before this change';
  const parsed = CreateListingBodySchema.safeParse({
    categoryId: form.categoryId,
    title: old.title === undefined ? form.title : standIn,
    description: old.description === undefined ? form.description : standIn,
    priceMinor: form.isFree ? 0 : typedPrice,
    isFree: form.isFree,
    isNegotiable: !form.isFree && form.isNegotiable,
    condition: form.condition,
    cityId: form.cityId,
    districtId: district,
    landmarkText: landmark === '' ? null : landmark,
    attributes,
    contactPrefs: { call: form.call, whatsapp: form.whatsapp, chat: false },
  });
  if (parsed.success) return { body: { ...parsed.data, ...old }, problems };
  // Whatever the texts above do not know (yet).
  return {
    body: null,
    problems: parsed.error.issues.map(({ path }) => ({
      field: FIELD_OF[String(path[0])] ?? 'title',
      rule: 'check',
    })),
  };
}

/** Attributes that the category does not have any more do not count. */
const hasChanged = (
  category: SellCategory,
  before: Record<string, unknown>,
  now: Record<string, unknown>,
) => category.attributes.some(({ key }) => !isSame(before[key] ?? null, now[key] ?? null));

const isTooShortWithoutContact = (text: string, min: number) =>
  textLength(stripContactInfo(text).text) < min;

function textProblem(
  field: 'title' | 'description',
  issues: readonly { code: string; params?: unknown }[],
): Problem {
  const { rule } = (issues[0] as { params?: { rule?: string } } | undefined)?.params ?? {};
  if (rule === 'caps' || rule === 'phone') return { field, rule };
  const [min, max] =
    field === 'title'
      ? [LISTING_RULES.titleMin, LISTING_RULES.titleMax]
      : [LISTING_RULES.descriptionMin, LISTING_RULES.descriptionMax];
  return { field, rule: 'length', min, max };
}

function attributeProblem({ path, code, limit }: AttributeIssue, category: SellCategory): Problem {
  const field: Field = `attributes.${path}`;
  const attribute = category.attributes.find(({ key }) => key === path);
  switch (code) {
    case 'required':
      return { field, rule: attribute && 'options' in attribute ? 'choose' : 'needed' };
    case 'too_small':
      return { field, rule: 'min', min: limit ?? 0 };
    case 'too_big':
      return { field, rule: 'max', max: limit ?? 0 };
    case 'too_short':
      return { field, rule: 'minLength', min: limit ?? 0 };
    case 'too_long':
      return { field, rule: 'maxLength', max: limit ?? 0 };
    case 'not_allowed':
      return {
        field,
        rule:
          attribute?.type === 'bool' && attribute.validation.mustBe === false
            ? 'mustBeNo'
            : 'mustBeYes',
      };
    case 'invalid_type':
      return { field, rule: attribute?.type === 'int' ? 'wholeNumber' : 'number' };
    case 'invalid_option':
    case 'unknown_attribute':
      return { field, rule: 'choose' };
  }
}

/** What the API found although we did not. `photos.N` keeps the number: the caller knows the photo. */
export function problemsOfApi(details: unknown): { problems: Problem[]; badPhotos: number[] } {
  const problems: Problem[] = [];
  const badPhotos: number[] = [];
  for (const issue of Array.isArray(details) ? (details as unknown[]) : []) {
    const { path = '', code = '' } = issue as { path?: string; code?: string };
    const [top = '', rest] = path.split('.');
    if (top === 'mediaIds' && rest !== undefined) {
      badPhotos.push(Number(rest));
    } else if (top === 'mediaIds') {
      problems.push({
        field: 'photos',
        rule: code === 'stock_photo' ? 'ownPhoto' : 'photosNeeded',
      });
    } else if (top === 'attributes' && rest !== undefined) {
      problems.push({ field: `attributes.${rest}`, rule: 'check' });
    } else {
      const field = FIELD_OF[top];
      if (!field) continue;
      const isGone = field === 'category' || field === 'city' || field === 'district';
      const isShort = code === 'too_short' && (field === 'title' || field === 'description');
      problems.push({
        field,
        rule: isGone ? 'unavailable' : isShort ? 'shortWithoutContact' : 'check',
      });
    }
  }
  return { problems, badPhotos };
}

/** The parts of a listing that a form is filled with. */
export interface ListingToEdit {
  title: string;
  description: string;
  priceMinor: number;
  isFree: boolean;
  isNegotiable: boolean;
  condition: ListingCondition;
  categoryId: string;
  cityId: string;
  districtId: string | null;
  landmarkText: string | null;
  attributes: Record<string, unknown>;
  call: boolean;
  whatsapp: boolean;
}

export function formOf(listing: ListingToEdit, catalog: SellCatalog): SellForm {
  const known = catalog.category(listing.categoryId)?.attributes ?? [];
  return {
    categoryId: listing.categoryId,
    title: listing.title,
    description: listing.description,
    // Attributes that an admin has removed are not in the form any more.
    attributes: Object.fromEntries(
      known.flatMap(({ key }): [string, string | string[] | boolean][] => {
        const value = listing.attributes[key];
        if (typeof value === 'number') return [[key, String(value)]];
        if (typeof value === 'string' || typeof value === 'boolean') return [[key, value]];
        return Array.isArray(value) ? [[key, value.map(String)]] : [];
      }),
    ),
    price: listing.isFree ? '' : priceText(listing.priceMinor),
    isFree: listing.isFree,
    isNegotiable: listing.isNegotiable,
    condition: listing.condition,
    cityId: listing.cityId,
    districtId: listing.districtId ?? '',
    showsLandmark: listing.landmarkText !== null,
    landmark: listing.landmarkText ?? '',
    call: listing.call,
    whatsapp: listing.whatsapp,
  };
}

/** Another category has other fields: keeps the answers that it asks for too. */
export function withCategory(form: SellForm, category: SellCategory): SellForm {
  const kept = category.attributes.flatMap((attribute): [string, string | string[] | boolean][] => {
    const value = form.attributes[attribute.key];
    if (value === undefined) return [];
    if ('options' in attribute) {
      const chosen = Array.isArray(value) ? value : [value];
      const known = attribute.options.map((option) => option.value);
      if (!chosen.every((one) => known.includes(String(one)))) return [];
      return Array.isArray(value) === (attribute.type === 'multi_enum')
        ? [[attribute.key, value]]
        : [];
    }
    return (typeof value === 'boolean') === (attribute.type === 'bool')
      ? [[attribute.key, value]]
      : [];
  });
  return { ...form, categoryId: category.id, attributes: Object.fromEntries(kept) };
}

/** What has to be sent so that `saved` becomes `body`. Empty: nothing. */
export function changesOf(saved: ListingBody, body: ListingBody): Partial<ListingBody> {
  return Object.fromEntries(
    Object.entries(body).filter(
      ([key, value]) =>
        key !== 'currency' && !isSame(value, saved[key as keyof ListingBody] as unknown),
    ),
  );
}

/** For JSON values. The order of keys does not matter. */
function isSame(a: unknown, b: unknown): boolean {
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return a === b;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const [first, second] = [a as Record<string, unknown>, b as Record<string, unknown>];
  const keys = Object.keys(first);
  return (
    keys.length === Object.keys(second).length &&
    keys.every((key) => isSame(first[key], second[key]))
  );
}

/** What was chosen or typed for an attribute, as buyers will read it. Empty: nothing. */
export function attributeText(
  attribute: AttributeSchema,
  form: SellForm,
  words: { yes: string; no: string },
): string {
  const value = form.attributes[attribute.key];
  if (value === undefined) return '';
  if (typeof value === 'boolean') return value ? words.yes : words.no;
  if ('options' in attribute) {
    const chosen = Array.isArray(value) ? value : [value];
    return attribute.options
      .filter((option) => chosen.includes(option.value))
      .map(({ label }) => label)
      .join(', ');
  }
  const text = String(value).trim();
  return text === '' ? '' : `${text}${attribute.unit ? ` ${attribute.unit}` : ''}`;
}
