'use client';

import Link from 'next/link';
import { useState } from 'react';

import type { Card } from '@/lib/card';

import { LinkPending } from './link-pending';

/** The whole card is the link. When the photo loads: see photo-script.ts. */
export function ListingCard({
  card,
  showPhoto,
  titleAs: Title = 'h3',
}: {
  card: Card;
  showPhoto: string;
  /** `h2` on pages without a heading between the title of the page and the cards. */
  titleAs?: 'h2' | 'h3' | undefined;
}) {
  const { href, title, price, place, age, publishedAt, image, placeholder } = card;
  const [isWanted, setIsWanted] = useState(false);
  return (
    <article className="relative flex h-full flex-col overflow-hidden rounded-lg border bg-surface">
      <div
        data-photo={isWanted ? 'wanted' : ''}
        // The script in <head> adds `data-near`, maybe before React looks at the page.
        suppressHydrationWarning
        className="relative aspect-square bg-line bg-cover"
        style={placeholder ? { backgroundImage: `url(${placeholder})` } : undefined}
      >
        {image && (
          <>
            {/* The CDN has the right size already; next/image would only add scripts. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={image}
              alt=""
              width={400}
              height={400}
              loading="lazy"
              decoding="async"
              className="absolute inset-0 size-full object-cover"
            />
            {!isWanted && (
              <button
                type="button"
                aria-label={`${showPhoto}: ${title}`}
                onClick={() => {
                  setIsWanted(true);
                }}
                className="absolute inset-0 z-10 hidden items-end justify-center p-2 low-data:flex"
              >
                <span className="rounded-full bg-surface px-3 py-1 text-sm font-medium">
                  {showPhoto}
                </span>
              </button>
            )}
          </>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-0.5 p-3">
        <p className="text-lg font-bold">
          <bdi>{price}</bdi>
        </p>
        <Title className="line-clamp-2 text-sm">
          <Link href={href} prefetch={false} className="after:absolute after:inset-0">
            <bdi>{title}</bdi>
            <LinkPending />
          </Link>
        </Title>
        <p className="mt-auto pt-1 text-xs text-ink-muted">
          {place} · <time dateTime={publishedAt}>{age}</time>
        </p>
      </div>
    </article>
  );
}
