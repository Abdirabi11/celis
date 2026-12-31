import type { AttributeSchema } from '@celis/contracts';

import { makeCatalog } from '@/lib/selling/catalog';
import type { SellCategory } from '@/lib/selling/catalog';
import { EMPTY_FORM } from '@/lib/selling/form';
import type { SellForm } from '@/lib/selling/form';
import { EMPTY_DRAFT } from '@/lib/selling/machine';
import type { Draft, SellPhoto } from '@/lib/selling/machine';

export const id = (n: number) => `019b0000-0000-7000-8000-${String(n).padStart(12, '0')}`;

const brand: AttributeSchema = {
  key: 'brand',
  label: 'Brand',
  unit: null,
  required: true,
  sortOrder: 0,
  filterable: true,
  type: 'enum',
  options: [
    { value: 'samsung', label: 'Samsung' },
    { value: 'tecno', label: 'Tecno' },
  ],
};
const ram: AttributeSchema = {
  key: 'ram',
  label: 'RAM',
  unit: 'GB',
  required: false,
  sortOrder: 1,
  filterable: false,
  type: 'int',
  validation: { min: 1, max: 64 },
};

const category = (
  n: number,
  name: string,
  attributes: AttributeSchema[] = [],
  children: SellCategory[] = [],
): SellCategory => ({ id: id(n), name, icon: null, maxPriceMinor: null, attributes, children });

export const PHONES = id(2);
export const LAPTOPS = id(3);
export const FURNITURE = id(4);
export const CITY = id(10);
export const DISTRICT = id(11);

export const catalog = makeCatalog(
  [
    category(
      1,
      'Electronics',
      [],
      [category(2, 'Phones', [brand]), category(3, 'Laptops', [brand, ram])],
    ),
    { ...category(4, 'Furniture'), maxPriceMinor: 100_000 },
  ],
  [{ id: CITY, name: 'Mogadishu', districts: [{ id: DISTRICT, name: 'Hodan' }] }],
);

export const goodForm: SellForm = {
  ...EMPTY_FORM,
  categoryId: PHONES,
  title: 'Samsung Galaxy A14',
  description: 'Works very well, used for one year.',
  attributes: { brand: 'samsung' },
  price: '95',
  condition: 'good',
  cityId: CITY,
  districtId: DISTRICT,
};

export const photo = (n: number, change: Partial<SellPhoto> = {}): SellPhoto => ({
  id: `photo-${String(n)}`,
  status: 'ready',
  progress: 1,
  blob: new Blob([`photo ${String(n)}`], { type: 'image/webp' }),
  sha256: String(n).padStart(64, '0'),
  originalBytes: 4_000_000,
  mediaId: id(100 + n),
  url: null,
  error: null,
  ...change,
});

export const goodDraft: Draft = {
  ...EMPTY_DRAFT,
  step: 'review',
  form: goodForm,
  photos: [photo(1), photo(2)],
};
