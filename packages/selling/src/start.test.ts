import { describe, expect, it } from 'vitest';

import { chooseDraft } from './start.js';
import { catalog, CITY, goodDraft, goodForm, id, PHONES } from './testing.js';

import type { ServerListing, StartWith } from './start.js';
import type { StoredDraft } from './store.js';

const SAVED_AT = '2026-12-31T10:00:00.000Z';
const listing: ServerListing = {
  id: id(50),
  updatedAt: SAVED_AT,
  title: 'From the server',
  description: goodForm.description,
  priceMinor: 9500,
  isFree: false,
  isNegotiable: false,
  condition: 'good',
  categoryId: PHONES,
  cityId: CITY,
  districtId: null,
  landmarkText: null,
  attributes: { brand: 'samsung', removed_by_admin: 1 },
  call: true,
  whatsapp: true,
  photos: [{ mediaId: id(101), url: 'https://media.test/1' }],
};
const choose = (startWith: StartWith, stored: StoredDraft[] = []) =>
  chooseDraft({ stored, userId: 'me', startWith, catalog });
const kept = (key: string, change: Partial<StoredDraft['draft']>, updatedAt: string) => ({
  key,
  draft: { ...goodDraft, ...change },
  updatedAt: Date.parse(updatedAt),
});

describe('chooseDraft', () => {
  it('a new one starts empty, or goes on with the one in this browser', () => {
    expect(choose({ kind: 'new', cityId: CITY })).toMatchObject({
      isFromStore: false,
      draft: { step: 'photos', form: { cityId: CITY, title: '' } },
    });
    const stored = kept('me/new', {}, SAVED_AT);
    expect(choose({ kind: 'new', cityId: CITY }, [stored])).toMatchObject({
      isFromStore: true,
      draft: { form: goodForm },
    });
  });

  it('fills the form with a listing; what an admin removed is gone', () => {
    const { draft } = choose({ kind: 'edit', listing });
    expect(draft).toMatchObject({
      mode: 'edit',
      step: 'review',
      listingId: listing.id,
      photos: [{ status: 'ready', mediaId: id(101) }],
    });
    expect(draft.form).toMatchObject({ price: '95', attributes: { brand: 'samsung' } });
  });

  it('prefers this browser, unless the listing was changed elsewhere after that', () => {
    const own = { listingId: listing.id, savedAt: '2026-12-31T08:00:00.000Z' };
    const newer = kept('me/new', own, '2026-12-31T11:00:00.000Z');
    expect(choose({ kind: 'draft', listing }, [newer])).toMatchObject({
      key: 'me/new',
      draft: { form: { title: goodForm.title }, savedAt: SAVED_AT },
    });
    const older = kept('me/new', own, '2026-12-31T09:00:00.000Z');
    expect(choose({ kind: 'draft', listing }, [older]).draft.form.title).toBe('From the server');
  });

  it('a refused listing is copied into a new one', () => {
    expect(choose({ kind: 'copy', listing }).draft).toMatchObject({
      mode: 'new',
      listingId: null,
      saved: null,
      form: { title: 'From the server' },
    });
  });
});
