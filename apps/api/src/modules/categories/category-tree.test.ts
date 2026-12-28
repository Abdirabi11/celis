import { describe, expect, it, vi } from 'vitest';

import { buildCategoryTree } from './category-tree.js';

import type { AttributeRow, CategoryRow, LabelIndex } from './category-tree.js';

const category = (id: string, over: Partial<CategoryRow> = {}): CategoryRow => ({
  id,
  parentId: null,
  slug: `${id}-slug`,
  icon: null,
  sortOrder: 0,
  maxPriceMinor: null,
  listingTtlDays: 30,
  translations: [],
  attributes: [],
  ...over,
});
const attribute = (over: Partial<AttributeRow> = {}): AttributeRow => ({
  id: 'attr',
  key: 'size',
  type: 'text',
  isRequired: false,
  isFilterable: false,
  unit: null,
  sortOrder: 0,
  validation: null,
  options: [],
  ...over,
});
const NO_LABELS: LabelIndex = new Map();
const noProblem = () => {
  throw new Error('unexpected bad rules');
};

describe('buildCategoryTree', () => {
  it('nests to any depth and drops rows whose parent is missing (inactive)', () => {
    const tree = buildCategoryTree(
      [
        category('a'),
        category('b', { parentId: 'a' }),
        category('c', { parentId: 'b' }),
        category('orphan', { parentId: 'hidden' }),
      ],
      NO_LABELS,
      'so',
      noProblem,
    );
    expect(tree).toHaveLength(1);
    expect(tree[0]?.children[0]?.children[0]).toMatchObject({ id: 'c', children: [] });
    expect(JSON.stringify(tree)).not.toContain('orphan');
  });

  it('falls back to Somali, then to the slug or key', () => {
    const labels: LabelIndex = new Map([
      ['attr', { so: 'Cabbir' }],
      ['o1', { so: 'Yar', en: 'Small' }],
    ]);
    const row = category('a', {
      translations: [{ locale: 'so', name: 'Dhar' }],
      attributes: [
        attribute({
          type: 'enum',
          options: [
            { id: 'o1', valueKey: 's' },
            { id: 'o2', valueKey: 'm' },
          ],
        }),
      ],
    });
    const [dhar, bare] = buildCategoryTree([row, category('b')], labels, 'en', noProblem);
    expect(dhar).toMatchObject({
      name: 'Dhar',
      attributes: [
        {
          label: 'Cabbir',
          options: [
            { value: 's', label: 'Small' },
            { value: 'm', label: 'm' },
          ],
        },
      ],
    });
    expect(bare?.name).toBe('b-slug');
  });

  it('reports rules it does not understand and keeps the attribute', () => {
    const onBadRules = vi.fn();
    const [row] = buildCategoryTree(
      [category('a', { attributes: [attribute({ validation: { maxLenght: 5 } })] })],
      NO_LABELS,
      'so',
      onBadRules,
    );
    expect(onBadRules).toHaveBeenCalledExactlyOnceWith('attr');
    expect(row?.attributes[0]).toMatchObject({ key: 'size', type: 'text', validation: {} });
  });

  it('sends prices as numbers', () => {
    const [row] = buildCategoryTree(
      [category('a', { maxPriceMinor: 500_000n })],
      NO_LABELS,
      'so',
      noProblem,
    );
    expect(row?.maxPriceMinor).toBe(500_000);
  });
});
