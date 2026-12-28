import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { assertSeedInvariants, loadSeedData, normalizeTerm, walkCategories } from './data.js';

import type { SeedData } from './data.js';

const SEED_DIR = join(import.meta.dirname, '..', '..', '..', 'prisma', 'seed-data');

const load = (): SeedData => loadSeedData(SEED_DIR);
const clone = (data: SeedData): SeedData => structuredClone(data);
const categoryBySlug = (data: SeedData, slug: string) =>
  [...walkCategories(data.categories.categories)].find((c) => c.node.slug === slug)?.node;

describe('prisma/seed-data', () => {
  it('passes schema validation and cross-row invariants', () => {
    expect(() => load()).not.toThrow();
  });

  it('covers the five seed cities with Mogadishu as the only launch city', () => {
    const cities = load().locations.regions.flatMap((r) => r.cities);
    expect(cities.map((c) => c.slug).sort()).toEqual([
      'baidoa',
      'garowe',
      'hargeisa',
      'kismayo',
      'mogadishu',
    ]);
    expect(cities.filter((c) => c.isLaunchCity).map((c) => c.slug)).toEqual(['mogadishu']);
  });

  it('lists all 17 Mogadishu districts and 3–5 districts elsewhere', () => {
    const cities = load().locations.regions.flatMap((r) => r.cities);
    for (const city of cities) {
      if (city.slug === 'mogadishu') {
        expect(city.districts.length).toBeGreaterThanOrEqual(17);
      } else {
        expect(city.districts.length).toBeGreaterThanOrEqual(3);
        expect(city.districts.length).toBeLessThanOrEqual(5);
      }
    }
  });

  it('flags the restricted categories for review', () => {
    const data = load();
    expect(categoryBySlug(data, 'smartphones')).toMatchObject({
      requiresReview: true,
      reviewAbovePriceMinor: 30000,
    });
    expect(categoryBySlug(data, 'laptops')?.requiresReview).toBe(true);
    expect(categoryBySlug(data, 'personal-care-cosmetics')?.requiresReview).toBe(true);
    expect(categoryBySlug(data, 'books')?.requiresReview).toBeUndefined();
  });

  it('requires cosmetics to be sealed', () => {
    const sealed = categoryBySlug(load(), 'personal-care-cosmetics')?.attributes?.find(
      (a) => a.key === 'sealed',
    );
    expect(sealed).toMatchObject({ type: 'bool', required: true, validation: { mustBe: true } });
  });

  it('has banned terms in every locale, with both actions', () => {
    const terms = load().bannedTerms.terms;
    expect(new Set(terms.map((t) => t.locale))).toEqual(new Set(['so', 'en', 'ar']));
    expect(new Set(terms.map((t) => t.action))).toEqual(new Set(['block', 'review']));
  });

  it('rejects a second launch city', () => {
    const data = clone(load());
    const hargeisa = data.locations.regions
      .flatMap((r) => r.cities)
      .find((c) => c.slug === 'hargeisa');
    if (!hargeisa) throw new Error('fixture missing hargeisa');
    hargeisa.isLaunchCity = true;
    expect(() => {
      assertSeedInvariants(data);
    }).toThrow(/launch city/);
  });

  it('rejects duplicate category slugs anywhere in the tree', () => {
    const data = clone(load());
    const first = data.categories.categories[0];
    if (!first) throw new Error('fixture has no categories');
    data.categories.categories.push({ ...first, children: [] });
    expect(() => {
      assertSeedInvariants(data);
    }).toThrow(/Duplicate category slug/);
  });

  it('rejects banned terms that only differ by case', () => {
    const data = clone(load());
    data.bannedTerms.terms.push({
      locale: 'en',
      pattern: 'GUN',
      action: 'block',
      group: 'weapons',
    });
    expect(() => {
      assertSeedInvariants(data);
    }).toThrow(/Duplicate banned term/);
  });
});

describe('normalizeTerm', () => {
  it('lower-cases, trims and NFC-normalises', () => {
    expect(normalizeTerm('  AK-47 ')).toBe('ak-47');
    expect(normalizeTerm('Café')).toBe('café');
    expect(normalizeTerm('سلاح')).toBe('سلاح');
  });
});
