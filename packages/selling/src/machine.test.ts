import { describe, expect, it } from 'vitest';

import {
  draftOf,
  EMPTY_DRAFT,
  hasContent,
  problemsOf,
  reduce,
  startState,
  STEPS,
} from './machine.js';
import { catalog, FURNITURE, goodDraft, goodForm, id, LAPTOPS, photo } from './testing.js';

import type { Draft, SellEvent, SellState } from './machine.js';

const after = (state: SellState, ...events: SellEvent[]) =>
  events.reduce((current, event) => reduce(current, event, catalog), state);
const at = (draft: Partial<Draft>, ...events: SellEvent[]) =>
  after(startState({ ...goodDraft, ...draft }), ...events);
const orderOf = ({ photos }: SellState) => photos.map((one) => one.id);

describe('steps', () => {
  it('leads from the photos to the review when everything is filled in', () => {
    let state = at({ step: 'photos' });
    const seen = [state.step];
    while (state.step !== 'review') {
      state = after(state, { type: 'wentOn' });
      seen.push(state.step);
    }
    expect(seen).toEqual([...STEPS]);
    expect(after(state, { type: 'wentBack' }).step).toBe('contact');
  });

  it('stays where something is missing, and says only that', () => {
    const state = after(startState(EMPTY_DRAFT), { type: 'wentOn' });
    expect(state.step).toBe('photos');
    expect(state.problems).toEqual([{ field: 'photos', rule: 'photosNeeded' }]);
  });

  it('a message goes away once its field changes', () => {
    const state = at(
      { step: 'details', form: { ...goodForm, title: '', attributes: {} } },
      { type: 'wentOn' },
    );
    expect(state.problems.map(({ field }) => field)).toEqual(['attributes.brand', 'title']);
    const fixed = after(state, { type: 'changed', change: { title: 'Samsung' } });
    expect(fixed.problems.map(({ field }) => field)).toEqual(['attributes.brand']);
    expect(
      after(fixed, { type: 'attributeChanged', key: 'brand', value: 'tecno' }).problems,
    ).toEqual([]);
  });

  it('goes back to the review after one thing was changed there', () => {
    const state = at({}, { type: 'opened', step: 'price' }, { type: 'wentOn' });
    expect(state).toMatchObject({ step: 'review', isFixing: false });
  });

  it('asks for the details that a new category needs', () => {
    const chosen = at(
      { form: { ...goodForm, categoryId: FURNITURE, attributes: {} } },
      { type: 'opened', step: 'category' },
      { type: 'categoryChosen', id: LAPTOPS },
      { type: 'wentOn' },
    );
    expect(chosen.step).toBe('details');
    const done = after(
      chosen,
      { type: 'attributeChanged', key: 'brand', value: 'tecno' },
      { type: 'wentOn' },
    );
    expect(done.step).toBe('review');
  });
});

describe('photos', () => {
  it('never more than ten', () => {
    const photos = Array.from({ length: 9 }, (_, i) => photo(i + 10));
    expect(at({}, { type: 'photosAdded', photos }).photos).toHaveLength(10);
  });

  it('the first is the cover; moving and removing', () => {
    const three = { photos: [photo(1), photo(2), photo(3)] };
    expect(orderOf(at(three, { type: 'photoMoved', id: 'photo-3', to: 0 }))).toEqual([
      'photo-3',
      'photo-1',
      'photo-2',
    ]);
    expect(orderOf(at(three, { type: 'photoMoved', id: 'photo-1', to: 1 }))).toEqual([
      'photo-2',
      'photo-1',
      'photo-3',
    ]);
    expect(orderOf(at(three, { type: 'photoRemoved', id: 'photo-1' }))).toEqual([
      'photo-2',
      'photo-3',
    ]);
  });

  it('a failed one has to be sent again or removed', () => {
    const state = at({ photos: [photo(1), photo(2, { status: 'failed', error: 'failed' })] });
    expect(problemsOf(state, catalog)).toEqual([{ field: 'photos', rule: 'photosFailed' }]);
  });
});

describe('publishing', () => {
  it('leads to the first step with a problem', () => {
    const state = at({ form: { ...goodForm, price: '', title: '' } }, { type: 'publishAsked' });
    expect(state).toMatchObject({ step: 'details', isFixing: true, wantsPublish: false });
    expect(state.problems).toHaveLength(2);
  });

  it('nothing changes while it is on its way; waiting can be ended', () => {
    const sending = at({}, { type: 'publishAsked' });
    expect(sending).toMatchObject({ wantsPublish: true, publishing: { status: 'sending' } });
    for (const event of [
      { type: 'changed', change: { title: 'Something else' } },
      { type: 'photoRemoved', id: 'photo-1' },
      { type: 'opened', step: 'price' },
      { type: 'publishCancelled' },
    ] satisfies SellEvent[]) {
      expect(after(sending, event), event.type).toBe(sending);
    }
    const cancelled = after(
      sending,
      { type: 'publishWaiting', reason: 'network' },
      { type: 'publishCancelled' },
    );
    expect(cancelled).toMatchObject({ wantsPublish: false, publishing: { status: 'idle' } });
  });

  it('goes on after a reload', () => {
    const waiting = at({}, { type: 'publishAsked' }, { type: 'publishWaiting', reason: 'network' });
    expect(startState(draftOf(waiting))).toMatchObject({
      wantsPublish: true,
      publishing: { status: 'waiting' },
    });
  });

  it('keeps the listing that would be repeated', () => {
    const state = at(
      {},
      { type: 'publishAsked' },
      { type: 'publishFailed', code: 'DUPLICATE_LISTING', existingListingId: id(7) },
    );
    expect(state).toMatchObject({
      wantsPublish: false,
      publishing: { status: 'failed', code: 'DUPLICATE_LISTING', existingListingId: id(7) },
    });
  });
});

it('a city alone is not worth keeping', () => {
  expect(hasContent({ ...EMPTY_DRAFT, form: { ...EMPTY_DRAFT.form, cityId: id(10) } })).toBe(false);
  expect(hasContent({ ...EMPTY_DRAFT, photos: [photo(1)] })).toBe(true);
});
