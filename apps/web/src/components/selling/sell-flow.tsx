'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useEffectEvent, useMemo, useRef, useState, useSyncExternalStore } from 'react';

import { makeCatalog } from '@celis/selling/catalog';
import type { SellCatalog, SellCategory, SellCity } from '@celis/selling/catalog';
import { SellController } from '@celis/selling/controller';
import { hasContent, STEPS } from '@celis/selling/machine';
import type { Publishing, Step } from '@celis/selling/machine';
import { Pauses } from '@celis/selling/pause';
import type { ReviewHours } from '@celis/selling/review-hours';
import { chooseDraft } from '@celis/selling/start';
import type { StartWith } from '@celis/selling/start';

import { Dialog } from '@/components/dialog';
import { Button, buttonClass, FormError, Skeleton } from '@/components/ui';
import { goTo } from '@/lib/post';
import { createCompressor } from '@/lib/selling/compressor';
import { browserApi } from '@/lib/selling/selling-api';
import { browserDrafts } from '@/lib/selling/store';

import { SellingProvider, useSelling } from './context';
import { OutcomeScreen } from './outcome';
import { PhotosStep } from './photos-step';
import { ReviewStep } from './review-step';
import { CategoryStep, ContactStep, DetailsStep, LocationStep, PriceStep } from './steps';

interface Props {
  userId: string;
  categories: SellCategory[];
  cities: SellCity[];
  startWith: StartWith;
  /** Why listings are refused, by code. */
  reasons: Record<string, string>;
  hours: ReviewHours;
}

/** Posts a listing, or edits one. Everything lives in the browser until it is sent. */
export function SellFlow({ userId, categories, cities, startWith, reasons, hours }: Props) {
  const locale = useLocale();
  const catalog = useMemo(() => makeCatalog(categories, cities), [categories, cities]);
  const [controller, setController] = useState<SellController | null>(null);
  const [isKept, setIsKept] = useState(false);
  const [hasDuplicate, setHasDuplicate] = useState(false);
  /** Counts the drafts that were thrown away. */
  const [round, setRound] = useState(0);

  const open = useEffectEvent(async (compressor: ReturnType<typeof createCompressor>) => {
    const stored = await browserDrafts.list(userId).catch(() => []);
    const { key, draft, isFromStore } = chooseDraft({ stored, userId, startWith, catalog });
    const created: SellController = new SellController(draft, {
      api: browserApi,
      store: browserDrafts,
      compressor,
      pauses: new Pauses(),
      catalog,
      storeKey: key,
      onSignedOut: () => {
        created.flush();
        const { pathname, search } = window.location;
        goTo(`/${locale}/login?reason=expired&next=${encodeURIComponent(pathname + search)}`);
      },
      onDuplicatePhoto: () => {
        setHasDuplicate(true);
      },
    });
    return { created, isFromStore };
  });

  useEffect(() => {
    let isOver = false;
    let current: SellController | null = null;
    const compressor = createCompressor();
    void open(compressor).then(({ created, isFromStore }) => {
      if (isOver) return;
      current = created;
      setController(created);
      setIsKept(isFromStore);
      created.start();
    });
    const onOnline = () => current?.wake();
    const onHide = () => {
      // Phones close pages in the background without a word.
      if (document.visibilityState === 'hidden') current?.flush();
      else current?.wake();
    };
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      isOver = true;
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onHide);
      current?.close();
      compressor.close();
    };
  }, [round]);

  if (!controller) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-9 w-1/2" />
        <Skeleton className="h-40" />
      </div>
    );
  }
  return (
    <Flow
      key={round}
      controller={controller}
      catalog={catalog}
      isKept={isKept}
      hasDuplicate={hasDuplicate}
      reasons={reasons}
      hours={hours}
      onDiscarded={() => {
        if (startWith.kind !== 'new') {
          // This page belongs to the draft that is gone.
          goTo(`/${locale}/post`);
          return;
        }
        setController(null);
        setHasDuplicate(false);
        setRound(round + 1);
      }}
    />
  );
}

function Flow({
  controller,
  catalog,
  isKept,
  hasDuplicate,
  reasons,
  hours,
  onDiscarded,
}: {
  controller: SellController;
  catalog: SellCatalog;
  isKept: boolean;
  hasDuplicate: boolean;
  onDiscarded: () => void;
} & Pick<Props, 'reasons' | 'hours'>) {
  const t = useTranslations('sell');
  const state = useSyncExternalStore(
    controller.subscribe,
    controller.getState,
    controller.getState,
  );
  const { step, publishing, mode, isFixing, saving, photos } = state;
  const form = useRef<HTMLFormElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const { dispatch } = controller;

  const lastStep = useRef<Step>(step);
  useEffect(() => {
    if (lastStep.current === step) return;
    lastStep.current = step;
    window.scrollTo(0, 0);
    // To the first field with a problem, or to the heading: screen readers read the new step.
    (problemIn(form.current) ?? heading.current)?.focus();
  }, [step]);

  if (publishing.status === 'done') {
    return <OutcomeScreen outcome={publishing.outcome} reasons={reasons} hours={hours} />;
  }
  const isLocked = publishing.status === 'waiting' || publishing.status === 'sending';
  const goOn = () => {
    dispatch(step === 'review' ? { type: 'publishAsked' } : { type: 'wentOn' });
    requestAnimationFrame(() => problemIn(form.current)?.focus());
  };
  return (
    <SellingProvider value={{ state, dispatch, controller, catalog }}>
      <div className="space-y-1">
        <p className="text-sm text-ink-muted">
          {t(mode === 'edit' ? 'editTitle' : 'title')}
          {!isFixing && mode === 'new' && (
            <> · {t('step', { number: STEPS.indexOf(step) + 1, count: STEPS.length })}</>
          )}
        </p>
        <h1 ref={heading} tabIndex={-1} className="text-2xl font-bold outline-none">
          {t(`steps.${step}`)}
        </h1>
        {mode === 'new' && (
          <div aria-hidden className="flex gap-1 pt-1">
            {STEPS.map((one, i) => (
              <span
                key={one}
                className={`h-1.5 flex-1 rounded-full ${i <= STEPS.indexOf(step) ? 'bg-primary' : 'bg-line'}`}
              />
            ))}
          </div>
        )}
      </div>
      {isKept && !isLocked && hasContent(state) && mode === 'new' && (
        <KeptDraft controller={controller} onDiscarded={onDiscarded} />
      )}
      <form
        ref={form}
        noValidate
        className="space-y-6"
        onSubmit={(event) => {
          event.preventDefault();
          goOn();
        }}
      >
        {step === 'photos' && <PhotosStep />}
        {step === 'category' && <CategoryStep onChosen={goOn} />}
        {step === 'details' && <DetailsStep />}
        {step === 'price' && <PriceStep />}
        {step === 'location' && <LocationStep />}
        {step === 'contact' && <ContactStep />}
        {step === 'review' && <ReviewStep isLocked={isLocked} />}
        {isLocked ? (
          <Progress publishing={publishing} />
        ) : (
          <>
            {publishing.status === 'failed' && <Refusal {...publishing} />}
            <div className="flex gap-3">
              {(step !== 'photos' || isFixing) && (step !== 'review' || mode === 'new') && (
                <Button
                  variant="outline"
                  onClick={() => {
                    dispatch({ type: 'wentBack' });
                  }}
                >
                  {t('back')}
                </Button>
              )}
              <Button type="submit" className="flex-1">
                {step === 'review'
                  ? t(mode === 'edit' ? 'saveChanges' : 'publish')
                  : t(isFixing ? 'done' : 'next')}
              </Button>
            </div>
          </>
        )}
      </form>
      <p role="status" className="min-h-5 text-sm text-ink-muted" data-testid="saving">
        {hasDuplicate && step === 'photos'
          ? t('photoTwice')
          : mode === 'new' && !isLocked && hasContent(state)
            ? t(
                saving === 'saving'
                  ? 'saving'
                  : saving === 'saved' && photos.every(({ status }) => status === 'ready')
                    ? 'saved'
                    : 'savedHere',
              )
            : null}
      </p>
    </SellingProvider>
  );
}

const problemIn = (form: HTMLElement | null) =>
  form?.querySelector<HTMLElement>('[aria-invalid="true"], [data-invalid]') ?? null;

/** The seller has tapped "publish": what we wait for, and a way out. */
function Progress({ publishing }: { publishing: Publishing }) {
  const t = useTranslations('sell');
  const { state, controller, dispatch } = useSelling();
  const isWaiting = publishing.status === 'waiting';
  const ready = state.photos.filter(({ status }) => status === 'ready').length;
  return (
    <div className="space-y-3 rounded-lg border bg-primary-soft p-4 text-primary-soft-text">
      <div role="status" data-testid="publishing" className="space-y-1">
        <p className="font-semibold">
          {!isWaiting
            ? t('sending')
            : publishing.reason === 'photos'
              ? t('waitingPhotos', { ready, count: state.photos.length })
              : t('waitingNetwork')}
        </p>
        {isWaiting && <p className="text-sm">{t('keepOpen')}</p>}
      </div>
      {isWaiting && (
        <div className="flex flex-wrap gap-2">
          <Button onClick={controller.wake}>{t('tryNow')}</Button>
          <Button
            variant="outline"
            onClick={() => {
              dispatch({ type: 'publishCancelled' });
            }}
          >
            {t('keepEditing')}
          </Button>
        </div>
      )}
    </div>
  );
}

/** The API said no, and not because of a field. */
function Refusal({ code, existingListingId }: { code: string; existingListingId?: string }) {
  const t = useTranslations('sell');
  const locale = useLocale();
  const key = `refusals.${code}` as Parameters<typeof t.has>[0];
  return (
    <div className="space-y-2 rounded-lg bg-danger-soft p-4">
      <FormError text={t(t.has(key) ? key : 'refusals.fallback')} />
      {existingListingId && (
        <a
          href={`/${locale}/me/listings?listing=${existingListingId}`}
          className={buttonClass('outline')}
        >
          {t('renewInstead')}
        </a>
      )}
    </div>
  );
}

function KeptDraft({
  controller,
  onDiscarded,
}: {
  controller: SellController;
  onDiscarded: () => void;
}) {
  const t = useTranslations('sell');
  const [isAsking, setIsAsking] = useState(false);
  const [isPending, setIsPending] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);
  const close = () => {
    setIsAsking(false);
  };
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 rounded-md bg-primary-soft px-3 text-primary-soft-text">
      <p className="py-2">{t('resumed')}</p>
      <Button
        variant="link"
        onClick={() => {
          setIsAsking(true);
        }}
      >
        {t('startOver')}
      </Button>
      <Dialog isOpen={isAsking} onClose={close} title={t('startOverTitle')} closeLabel={t('close')}>
        <p>{t('startOverText')}</p>
        <FormError text={hasFailed ? t('photoErrors.failed') : null} />
        <div className="mt-4 flex gap-3">
          <Button variant="outline" onClick={close}>
            {t('back')}
          </Button>
          <Button
            variant="danger"
            disabled={isPending}
            onClick={() => {
              setIsPending(true);
              controller.discard().then(onDiscarded, () => {
                setHasFailed(true);
                setIsPending(false);
              });
            }}
          >
            {t('startOver')}
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
