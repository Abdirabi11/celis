'use client';

import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import { useRef, useState } from 'react';

import type { KeyboardEvent } from 'react';

export interface GalleryPhoto {
  id: string;
  card: { url: string; w: number };
  full: { url: string; w: number; h: number };
  /** The same as `full`, smaller, for browsers that know AVIF. */
  avif: { url: string; w: number };
  placeholder: string | null;
  /** "Photo 1 of 3" */
  label: string;
}

/**
 * A row that scrolls from photo to photo: swiping is the browser's own, from right to left in
 * Arabic too, and works without scripts. Photos load like in the feed: photo-script.ts.
 */
export function Gallery({
  photos,
  title,
  texts,
}: {
  photos: GalleryPhoto[];
  title: string;
  texts: { photos: string; previous: string; next: string; showPhoto: string };
}) {
  const row = useRef<HTMLUListElement>(null);
  const [current, setCurrent] = useState(0);
  const [wanted, setWanted] = useState<readonly string[]>([]);

  const show = (index: number) => {
    const photo = row.current?.children[index];
    if (!row.current || !photo) return;
    // Differences, not positions: those are negative from right to left.
    const left = photo.getBoundingClientRect().left - row.current.getBoundingClientRect().left;
    row.current.scrollBy({ left });
  };
  const onScroll = () => {
    if (!row.current) return;
    const { scrollLeft, clientWidth } = row.current;
    if (clientWidth > 0) setCurrent(Math.round(Math.abs(scrollLeft) / clientWidth));
  };
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const isRtl = getComputedStyle(event.currentTarget).direction === 'rtl';
    show(current + (isRtl ? -step : step));
  };

  const arrow =
    'absolute top-1/2 hidden size-tap -translate-y-1/2 items-center justify-center rounded-full bg-surface shadow disabled:opacity-40 md:flex noscript:hidden';
  return (
    <section
      aria-label={texts.photos}
      onKeyDown={onKeyDown}
      className="relative overflow-hidden rounded-lg border bg-line"
    >
      <ul
        ref={row}
        // Focusable, for the arrow keys.
        tabIndex={0}
        aria-label={texts.photos}
        onScroll={onScroll}
        className="flex snap-x snap-mandatory [scrollbar-width:none] overflow-x-auto overscroll-x-contain motion-safe:scroll-smooth"
      >
        {photos.map(({ id, card, full, avif, placeholder, label }, i) => {
          const isWanted = wanted.includes(id);
          return (
            <li
              key={id}
              data-photo={isWanted ? 'wanted' : ''}
              // See listing-card.tsx.
              suppressHydrationWarning
              className="relative aspect-square w-full shrink-0 snap-center bg-cover bg-center"
              style={placeholder ? { backgroundImage: `url(${placeholder})` } : undefined}
            >
              <picture>
                <source type="image/avif" srcSet={`${avif.url} ${String(avif.w)}w`} sizes={SIZES} />
                <img
                  src={full.url}
                  srcSet={`${card.url} ${String(card.w)}w, ${full.url} ${String(full.w)}w`}
                  sizes={SIZES}
                  alt={`${title}. ${label}`}
                  width={full.w}
                  height={full.h}
                  loading="lazy"
                  fetchPriority={i === 0 ? 'high' : 'auto'}
                  decoding="async"
                  className="absolute inset-0 size-full object-contain"
                />
              </picture>
              {!isWanted && (
                <button
                  type="button"
                  aria-label={`${texts.showPhoto}: ${label}`}
                  onClick={() => {
                    setWanted([...wanted, id]);
                  }}
                  className="absolute inset-0 hidden items-center justify-center low-data:flex"
                >
                  <span className="rounded-full bg-surface px-4 py-2 font-medium">
                    {texts.showPhoto}
                  </span>
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {photos.length > 1 && (
        <>
          <button
            type="button"
            aria-label={texts.previous}
            disabled={current === 0}
            onClick={() => {
              show(current - 1);
            }}
            className={`${arrow} start-3`}
          >
            <ChevronLeftIcon aria-hidden className="size-6 rtl:-scale-x-100" />
          </button>
          <button
            type="button"
            aria-label={texts.next}
            disabled={current === photos.length - 1}
            onClick={() => {
              show(current + 1);
            }}
            className={`${arrow} end-3`}
          >
            <ChevronRightIcon aria-hidden className="size-6 rtl:-scale-x-100" />
          </button>
          <p
            aria-hidden
            className="absolute end-3 bottom-3 rounded-full bg-ink/75 px-3 py-1 text-sm text-primary-text noscript:hidden"
          >
            <bdi dir="ltr">{`${String(current + 1)} / ${String(photos.length)}`}</bdi>
          </p>
        </>
      )}
    </section>
  );
}

/** The page is at most 64rem wide, and the photo takes three of five parts of it. */
const SIZES = '(min-width: 64rem) 36rem, (min-width: 48rem) 58vw, calc(100vw - 2rem)';
