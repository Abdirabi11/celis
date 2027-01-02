import { LISTING_RULES } from '@celis/contracts/listings';

import { checkForm, EMPTY_FORM, withCategory } from './form.js';

import type { SellCatalog } from './catalog.js';
import type { Field, ListingBody, Problem, SellForm } from './form.js';
import type { PhotoFile } from './photos.js';

export const STEPS = [
  'photos',
  'category',
  'details',
  'price',
  'location',
  'contact',
  'review',
] as const;
export type Step = (typeof STEPS)[number];

/**
 * `new`: not published yet. `edit`: online, so nothing is sent before the seller says so.
 * A refused or expired listing is copied into a new one: the API does not change those.
 */
export type Mode = 'new' | 'edit';

export type PhotoStatus =
  /** Being made smaller. */
  | 'preparing'
  /** Waiting for its turn. */
  | 'queued'
  | 'uploading'
  /** The connection broke; it goes on by itself. */
  | 'waiting'
  /** Sent; the server makes its sizes. */
  | 'processing'
  | 'ready'
  | 'failed';

export interface SellPhoto {
  id: string;
  status: PhotoStatus;
  /** 0 to 1, while uploading. */
  progress: number;
  /** The small version, until it is sent. null: only on the server. */
  blob: PhotoFile | null;
  /**
   * The file that was chosen, until the small version exists. Only the app has it: a browser loses
   * the file when the page closes.
   */
  source?: PhotoFile | null;
  sha256: string | null;
  /** Size of the file that was chosen. */
  originalBytes: number | null;
  mediaId: string | null;
  /** Address of the picture on the server. */
  url: string | null;
  /** Why it failed: a key of `sell.photoErrors`. */
  error: PhotoError | null;
}
export type PhotoError =
  'unreadable' | 'unsafe' | 'too_many_pixels' | 'dailyLimit' | 'gone' | 'failed';

/** What is kept on the device. */
export interface Draft {
  mode: Mode;
  step: Step;
  form: SellForm;
  photos: SellPhoto[];
  /** The draft (or the listing) at the API. */
  listingId: string | null;
  /** What the API has of it. */
  saved: ListingBody | null;
  /** `updatedAt` of the listing at the last contact with the API. */
  savedAt: string | null;
  /**
   * A first save without an answer. It is repeated with the same key and the same body, so that no
   * second draft appears when only the answer was lost.
   */
  creating: { key: string; body: ListingBody } | null;
  /** The seller tapped "publish". Goes on after a reload. */
  wantsPublish: boolean;
}

export interface Outcome {
  id: string;
  title: string;
  status: 'active' | 'pending_review' | 'rejected';
  rejectionReason: string | null;
}

export type Publishing =
  | { status: 'idle' }
  | { status: 'waiting'; reason: 'photos' | 'network' }
  | { status: 'sending' }
  | { status: 'failed'; code: string; existingListingId?: string }
  | { status: 'done'; outcome: Outcome };

export interface SellState extends Draft {
  /** Shown under the fields. */
  problems: Problem[];
  /** The seller came from the review to change one thing: "continue" leads back there. */
  isFixing: boolean;
  publishing: Publishing;
  saving: 'no' | 'saving' | 'saved' | 'offline';
}

export type SellEvent =
  | { type: 'changed'; change: Partial<SellForm> }
  | { type: 'attributeChanged'; key: string; value: string | string[] | boolean | undefined }
  | { type: 'categoryChosen'; id: string }
  | { type: 'wentOn' }
  | { type: 'wentBack' }
  /** From the review. */
  | { type: 'opened'; step: Step }
  | { type: 'photosAdded'; photos: SellPhoto[] }
  | { type: 'photoUpdated'; id: string; change: Partial<SellPhoto> }
  | { type: 'photoRemoved'; id: string }
  | { type: 'photoMoved'; id: string; to: number }
  | { type: 'savingStarted'; creating?: { key: string; body: ListingBody } }
  | { type: 'saveFailed'; isOffline: boolean; forget?: 'request' | 'listing' }
  | { type: 'saved'; listingId: string; body: ListingBody; savedAt: string }
  | { type: 'publishAsked' }
  | { type: 'publishCancelled' }
  | { type: 'publishWaiting'; reason: 'photos' | 'network' }
  | { type: 'publishSending' }
  | { type: 'publishRefused'; problems: Problem[] }
  | { type: 'publishFailed'; code: string; existingListingId?: string }
  | { type: 'published'; outcome: Outcome };

export const EMPTY_DRAFT: Draft = {
  mode: 'new',
  step: 'photos',
  form: EMPTY_FORM,
  photos: [],
  listingId: null,
  saved: null,
  savedAt: null,
  creating: null,
  wantsPublish: false,
};

export function startState(draft: Draft): SellState {
  return {
    ...draft,
    problems: [],
    isFixing: false,
    saving: draft.saved ? 'saved' : 'no',
    publishing: draft.wantsPublish ? { status: 'waiting', reason: 'network' } : { status: 'idle' },
  };
}

export const draftOf = (state: SellState): Draft => ({
  mode: state.mode,
  step: state.step,
  form: state.form,
  photos: state.photos,
  listingId: state.listingId,
  saved: state.saved,
  savedAt: state.savedAt,
  creating: state.creating,
  wantsPublish: state.wantsPublish,
});

/** Something to keep: more than what the form starts with. */
export const hasContent = ({ form, photos, listingId }: Draft): boolean =>
  photos.length > 0 ||
  listingId !== null ||
  [form.categoryId, form.title, form.description, form.price].some((text) => text !== '');

export function stepOf(field: Field): Step {
  switch (field) {
    case 'photos':
      return 'photos';
    case 'category':
      return 'category';
    case 'price':
    case 'condition':
      return 'price';
    case 'city':
    case 'district':
    case 'landmark':
      return 'location';
    case 'contact':
      return 'contact';
    default:
      return 'details';
  }
}

/** Everything that is wrong now. */
export function problemsOf(state: SellState, catalog: SellCatalog): Problem[] {
  const problems: Problem[] = [];
  if (state.photos.length === 0) problems.push({ field: 'photos', rule: 'photosNeeded' });
  else if (state.photos.some(({ status }) => status === 'failed')) {
    problems.push({ field: 'photos', rule: 'photosFailed' });
  }
  return [...problems, ...checkState(state, catalog).problems];
}

export const checkState = ({ form, mode, saved }: SellState, catalog: SellCatalog) =>
  checkForm(form, catalog, mode === 'edit' ? saved : null);

const isLocked = ({ publishing }: SellState) =>
  publishing.status === 'waiting' ||
  publishing.status === 'sending' ||
  publishing.status === 'done';

/** All rules of the flow. Knows nothing about the network or the browser. */
export function reduce(state: SellState, event: SellEvent, catalog: SellCatalog): SellState {
  switch (event.type) {
    // ── The seller ─────────────────────────────────────────────────────────
    case 'changed':
      return edited(state, { ...state.form, ...event.change }, (field) =>
        Object.keys(event.change).some((key) => isAbout(field, key as keyof SellForm)),
      );
    case 'attributeChanged': {
      const attributes = { ...state.form.attributes };
      if (event.value === undefined) Reflect.deleteProperty(attributes, event.key);
      else attributes[event.key] = event.value;
      return edited(
        state,
        { ...state.form, attributes },
        (field) => field === `attributes.${event.key}`,
      );
    }
    case 'categoryChosen': {
      const category = catalog.category(event.id);
      if (!category || isLocked(state)) return state;
      return edited(
        state,
        withCategory(state.form, category),
        (field) => field === 'category' || field.startsWith('attributes.'),
      );
    }
    case 'wentOn': {
      if (isLocked(state) || state.step === 'review') return state;
      const problems = problemsOf(state, catalog).filter(
        ({ field }) => stepOf(field) === state.step,
      );
      if (problems.length > 0) return { ...state, problems };
      // Another category may ask for more: one step further, not back to the review.
      const next =
        state.isFixing && !(state.step === 'category' && hasOpenDetails(state, catalog))
          ? 'review'
          : (STEPS[STEPS.indexOf(state.step) + 1] ?? 'review');
      return {
        ...state,
        step: next,
        problems: [],
        isFixing: state.isFixing && next !== 'review',
      };
    }
    case 'wentBack': {
      if (isLocked(state)) return state;
      const step = state.isFixing ? 'review' : (STEPS[STEPS.indexOf(state.step) - 1] ?? 'photos');
      return { ...state, step, problems: [], isFixing: false, publishing: { status: 'idle' } };
    }
    case 'opened':
      if (isLocked(state)) return state;
      return {
        ...state,
        step: event.step,
        isFixing: event.step !== 'review',
        problems: state.problems.filter(({ field }) => stepOf(field) === event.step),
        publishing: { status: 'idle' },
      };

    // ── Photos ─────────────────────────────────────────────────────────────
    case 'photosAdded': {
      if (isLocked(state)) return state;
      const photos = [...state.photos, ...event.photos].slice(0, LISTING_RULES.photosMax);
      return { ...state, photos, problems: withoutPhotoProblems(state) };
    }
    case 'photoUpdated':
      return {
        ...state,
        photos: state.photos.map((photo) =>
          photo.id === event.id ? { ...photo, ...event.change } : photo,
        ),
      };
    case 'photoRemoved':
      if (isLocked(state)) return state;
      return {
        ...state,
        photos: state.photos.filter(({ id }) => id !== event.id),
        problems: withoutPhotoProblems(state),
      };
    case 'photoMoved': {
      const photo = state.photos.find(({ id }) => id === event.id);
      if (!photo || isLocked(state)) return state;
      const photos = state.photos.filter(({ id }) => id !== event.id);
      photos.splice(Math.max(0, event.to), 0, photo);
      return { ...state, photos };
    }

    // ── The draft at the API ───────────────────────────────────────────────
    case 'savingStarted':
      return { ...state, saving: 'saving', creating: event.creating ?? state.creating };
    case 'saveFailed':
      return {
        ...state,
        saving: event.isOffline ? 'offline' : 'no',
        ...(event.forget ? { creating: null } : {}),
        ...(event.forget === 'listing' ? { listingId: null, saved: null, savedAt: null } : {}),
      };
    case 'saved':
      return {
        ...state,
        saving: 'saved',
        creating: null,
        listingId: event.listingId,
        saved: event.body,
        savedAt: event.savedAt,
      };

    // ── Publishing ─────────────────────────────────────────────────────────
    case 'publishAsked': {
      if (isLocked(state)) return state;
      const problems = problemsOf(state, catalog);
      if (problems.length > 0) return refused(state, problems);
      return {
        ...state,
        wantsPublish: true,
        problems: [],
        publishing: { status: 'sending' },
      };
    }
    case 'publishCancelled':
      // What is on its way cannot be called back.
      if (state.publishing.status !== 'waiting') return state;
      return { ...state, wantsPublish: false, publishing: { status: 'idle' } };
    case 'publishWaiting':
      if (!state.wantsPublish) return state;
      return { ...state, publishing: { status: 'waiting', reason: event.reason } };
    case 'publishSending':
      if (!state.wantsPublish) return state;
      return { ...state, publishing: { status: 'sending' } };
    case 'publishRefused':
      return refused(state, event.problems);
    case 'publishFailed': {
      const { code, existingListingId } = event;
      return {
        ...state,
        wantsPublish: false,
        publishing: {
          status: 'failed',
          code,
          ...(existingListingId === undefined ? {} : { existingListingId }),
        },
      };
    }
    case 'published':
      return {
        ...state,
        wantsPublish: false,
        problems: [],
        publishing: { status: 'done', outcome: event.outcome },
      };
  }
}

/** To the first step where something is wrong. */
function refused(state: SellState, problems: Problem[]): SellState {
  const steps = problems.map(({ field }) => stepOf(field));
  const step = STEPS.find((one) => steps.includes(one)) ?? 'review';
  return {
    ...state,
    step,
    isFixing: step !== 'review',
    problems,
    wantsPublish: false,
    publishing: { status: 'idle' },
  };
}

/** Takes the messages away from the fields that were changed. */
function edited(state: SellState, form: SellForm, isFixed: (field: Field) => boolean): SellState {
  if (isLocked(state)) return state;
  return {
    ...state,
    form,
    problems: state.problems.filter(({ field }) => !isFixed(field)),
    publishing: { status: 'idle' },
  };
}

const withoutPhotoProblems = ({ problems }: SellState) =>
  problems.filter(({ field }) => field !== 'photos');

const hasOpenDetails = (state: SellState, catalog: SellCatalog) =>
  problemsOf(state, catalog).some(({ field }) => field.startsWith('attributes.'));

function isAbout(field: Field, key: keyof SellForm): boolean {
  switch (key) {
    case 'categoryId':
      return field === 'category';
    case 'isFree':
    case 'isNegotiable':
      return field === 'price';
    case 'cityId':
      return field === 'city' || field === 'district';
    case 'districtId':
      return field === 'district';
    case 'showsLandmark':
      return field === 'landmark';
    case 'call':
    case 'whatsapp':
      return field === 'contact';
    default:
      return field === key;
  }
}
