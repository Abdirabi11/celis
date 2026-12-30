import { describe, expect, it } from 'vitest';

import {
  attributeIssues,
  AttributeKeySchema,
  CreateAttributeBodySchema,
  CreateCategoryBodySchema,
  LocalizedNamesSchema,
  OrderAttributesBodySchema,
  SlugSchema,
  UpdateCategoryBodySchema,
} from './admin-catalog.js';
import { AuditLogQuerySchema } from './audit.js';

const labels = { so: 'Cabbir' };
const paths = (result: { error?: { issues: { path: PropertyKey[] }[] } | undefined }) =>
  result.error?.issues.map((issue) => issue.path.join('.'));

it('needs a Somali name; the others can be missing', () => {
  expect(LocalizedNamesSchema.parse({ so: ' Buugaag ' })).toEqual({
    so: 'Buugaag',
    en: null,
    ar: null,
  });
  expect(LocalizedNamesSchema.safeParse({ so: ' ', en: 'Books' }).success).toBe(false);
});

it.each([
  ['laptops', true],
  ['tv-and-audio', true],
  ['TVs', false],
  ['a--b', false],
  ['-a', false],
  ['a b', false],
  // Looks like an ID.
  ['0193b3c4-5e6f-7a8b-9c0d-1e2f3a4b5c6d', false],
])('slug %s: %s', (slug, valid) => {
  expect(SlugSchema.safeParse(slug).success).toBe(valid);
});

it.each([
  ['ram_gb', true],
  ['2nd', false],
  ['RAM', false],
  ['constructor', false],
])('attribute key %s: %s', (key, valid) => {
  expect(AttributeKeySchema.safeParse(key).success).toBe(valid);
});

describe('CreateAttributeBodySchema', () => {
  it('fills in the usual', () => {
    expect(CreateAttributeBodySchema.parse({ key: 'size', type: 'text', labels })).toEqual({
      key: 'size',
      type: 'text',
      labels: { so: 'Cabbir', en: null, ar: null },
      required: false,
      filterable: false,
      unit: null,
      validation: {},
      options: [],
    });
  });

  it('checks what the type allows', () => {
    const check = (body: object) =>
      paths(CreateAttributeBodySchema.safeParse({ key: 'size', labels, ...body }));
    const option = { value: 'l', labels };
    expect(check({ type: 'enum', options: [option] })).toBeUndefined();
    expect(check({ type: 'enum' })).toEqual(['options']);
    expect(check({ type: 'multi_enum', options: [option, option] })).toEqual(['options.1.value']);
    expect(check({ type: 'text', options: [option] })).toEqual(['options']);
    expect(check({ type: 'text', validation: { minLength: 9, maxLength: 3 } })).toEqual([
      'validation.maxLength',
    ]);
    expect(check({ type: 'bool', validation: { min: 3 } })).toEqual(['validation']);
    expect(check({ type: 'bool', validation: { mustBe: true } })).toBeUndefined();
  });
});

it('says what is wrong with the range', () => {
  expect(attributeIssues('int', { validation: { min: 3, max: 1 }, options: [] })).toEqual([
    { path: 'validation.max', message: 'must not be below the minimum', code: 'custom' },
  ]);
});

it('categories have defaults only when they are new', () => {
  expect(CreateCategoryBodySchema.parse({ slug: 'cars', names: labels })).toMatchObject({
    parentId: null,
    isActive: true,
    listingTtlDays: 30,
  });
  expect(UpdateCategoryBodySchema.parse({ icon: 'car' })).toEqual({ icon: 'car' });
  expect(UpdateCategoryBodySchema.safeParse({}).success).toBe(false);
  expect(UpdateCategoryBodySchema.safeParse({ slug: 'cars' }).success).toBe(false);
});

it('an order names everything once', () => {
  const id = '0193b3c4-5e6f-7a8b-9c0d-1e2f3a4b5c6d';
  expect(OrderAttributesBodySchema.safeParse({ ids: [id] }).success).toBe(true);
  expect(OrderAttributesBodySchema.safeParse({ ids: [id, id] }).success).toBe(false);
});

it('the audit log is asked for whole days, in order', () => {
  const ok = (query: object) => AuditLogQuerySchema.safeParse(query).success;
  expect(ok({ from: '2027-01-31', to: '2027-01-31' })).toBe(true);
  expect(ok({ from: '2027-02-01', to: '2027-01-31' })).toBe(false);
  expect(ok({ from: 'yesterday' })).toBe(false);
});
