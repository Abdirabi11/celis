'use client';

import { ChevronLeftIcon, ChevronRightIcon, ZoomInIcon, ZoomOutIcon } from 'lucide-react';
import { useState } from 'react';

import type { ListingReview } from '@celis/contracts';
import { formatMessage } from '@celis/i18n/admin';

import { useMessages } from '@/components/messages';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

type Photo = ListingReview['listing']['photos'][number];

/** Every photo at its full size at once, so that nothing is missed. A click enlarges. */
export function Photos({
  photos,
  zoomed,
  onZoom,
}: {
  photos: readonly Photo[];
  /** The enlarged photo; null: none. */
  zoomed: number | null;
  onZoom: (index: number | null) => void;
}) {
  const { review } = useMessages();
  if (photos.length === 0) return <p className="text-muted-foreground">{review.noPhotos}</p>;
  const title = (index: number) =>
    formatMessage(review.photo, { index: index + 1, count: photos.length });
  const current = zoomed === null ? undefined : photos[zoomed];
  return (
    <>
      <ul className={cn('grid gap-3', photos.length > 1 && 'sm:grid-cols-2')}>
        {photos.map(({ mediaId, variants: { full } }, index) => (
          <li key={mediaId}>
            <button
              type="button"
              aria-label={`${title(index)}: ${review.zoomIn}`}
              onClick={() => {
                onZoom(index);
              }}
              className="block w-full cursor-zoom-in overflow-hidden rounded-md bg-muted outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- ready-made sizes from the CDN */}
              <img
                src={full.url}
                alt={title(index)}
                width={full.w}
                height={full.h}
                className="mx-auto max-h-[32rem] w-full object-contain"
              />
            </button>
          </li>
        ))}
      </ul>
      <Dialog
        open={current !== undefined}
        onOpenChange={(isOpen) => {
          if (!isOpen) onZoom(null);
        }}
      >
        {current && zoomed !== null && (
          <ZoomedPhoto
            key={current.mediaId}
            photo={current}
            title={title(zoomed)}
            onMove={
              photos.length > 1
                ? (step) => {
                    onZoom((zoomed + step + photos.length) % photos.length);
                  }
                : undefined
            }
          />
        )}
      </Dialog>
    </>
  );
}

function ZoomedPhoto({
  photo,
  title,
  onMove,
}: {
  photo: Photo;
  title: string;
  onMove: ((step: number) => void) | undefined;
}) {
  const { review, common } = useMessages();
  const [isLarge, setIsLarge] = useState(false);
  const { full } = photo.variants;
  return (
    <DialogContent
      closeLabel={common.close}
      aria-describedby={undefined}
      className="flex h-[94dvh] max-h-none max-w-[96vw] flex-col p-3"
      onKeyDown={(event) => {
        if (event.key === 'ArrowLeft') onMove?.(-1);
        else if (event.key === 'ArrowRight') onMove?.(1);
        else if (event.key.toLowerCase() === 'z') setIsLarge(!isLarge);
      }}
    >
      <div className="flex items-center gap-2 pe-10">
        <DialogTitle className="me-auto text-sm font-medium">{title}</DialogTitle>
        {onMove && (
          <>
            <Button
              variant="ghost"
              size="icon"
              aria-label={review.previousPhoto}
              onClick={() => {
                onMove(-1);
              }}
            >
              <ChevronLeftIcon aria-hidden />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label={review.nextPhoto}
              onClick={() => {
                onMove(1);
              }}
            >
              <ChevronRightIcon aria-hidden />
            </Button>
          </>
        )}
        <Button
          variant="ghost"
          size="icon"
          aria-label={isLarge ? review.zoomOut : review.zoomIn}
          onClick={() => {
            setIsLarge(!isLarge);
          }}
        >
          {isLarge ? <ZoomOutIcon aria-hidden /> : <ZoomInIcon aria-hidden />}
        </Button>
      </div>
      <div className="mt-2 min-h-0 flex-1 overflow-auto rounded-md bg-muted">
        {/* eslint-disable-next-line @next/next/no-img-element -- ready-made sizes from the CDN */}
        <img
          src={full.url}
          alt={title}
          className={cn(isLarge ? 'w-[250%] max-w-none' : 'size-full object-contain')}
        />
      </div>
    </DialogContent>
  );
}
