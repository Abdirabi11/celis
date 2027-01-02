'use client';

import {
  CameraIcon,
  CheckIcon,
  GripVerticalIcon,
  RefreshCwIcon,
  StarIcon,
  TriangleAlertIcon,
  XIcon,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRef, useState } from 'react';

import { LISTING_RULES } from '@celis/contracts/listings';
import type { SellPhoto } from '@celis/selling/machine';

import { buttonClass, FormError } from '@/components/ui';
import { cn } from '@/lib/cn';

import { useProblem, useSelling } from './context';
import { PhotoPicture } from './photo-picture';

import type { KeyboardEvent, PointerEvent } from 'react';

const MAX = LISTING_RULES.photosMax;

export function PhotosStep() {
  const t = useTranslations('sell');
  const { state, controller, dispatch } = useSelling();
  const { photos } = state;
  const problem = useProblem('photos');
  const [hasLeftOut, setHasLeftOut] = useState(false);
  /** Moved with a finger or the mouse, and the photo it would take the place of. */
  const [drag, setDrag] = useState<{ id: string; over: number } | null>(null);
  const list = useRef<HTMLUListElement>(null);

  const add = (files: File[]) => {
    setHasLeftOut(photos.length + files.length > MAX);
    controller.addPhotos(files);
  };
  const move = (id: string, to: number) => {
    if (to < 0 || to >= photos.length) return;
    dispatch({ type: 'photoMoved', id, to });
    // The browser forgets the focus when the element changes its place.
    requestAnimationFrame(() => {
      list.current?.querySelector<HTMLElement>(`[data-photo-id="${id}"] [data-handle]`)?.focus();
    });
  };
  const handle = (photo: SellPhoto, index: number) => ({
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      event.currentTarget.setPointerCapture(event.pointerId);
      setDrag({ id: photo.id, over: index });
    },
    onPointerMove: ({ clientX, clientY }: PointerEvent<HTMLElement>) => {
      if (!drag) return;
      const target = document.elementFromPoint(clientX, clientY)?.closest('[data-photo-id]');
      const over = photos.findIndex(({ id }) => id === target?.getAttribute('data-photo-id'));
      if (over !== -1 && over !== drag.over) setDrag({ ...drag, over });
    },
    onPointerUp: () => {
      if (drag && drag.over !== index) move(drag.id, drag.over);
      setDrag(null);
    },
    onPointerCancel: () => {
      setDrag(null);
    },
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      const isRtl = getComputedStyle(event.currentTarget).direction === 'rtl';
      const step = {
        ArrowUp: -1,
        ArrowDown: 1,
        ArrowLeft: isRtl ? 1 : -1,
        ArrowRight: isRtl ? -1 : 1,
      }[event.key];
      if (step === undefined) return;
      event.preventDefault();
      move(photo.id, index + step);
    },
  });

  return (
    <div className="space-y-4">
      <p className="text-ink-muted">
        {t('photosHint', { max: MAX })} {photos.length > 1 && t('photosMove')}
      </p>
      {photos.length > 0 && (
        <ul ref={list} className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {photos.map((photo, index) => (
            <li
              key={photo.id}
              data-photo-id={photo.id}
              data-status={photo.status}
              className={cn(
                'overflow-hidden rounded-lg border bg-surface',
                drag?.id === photo.id && 'opacity-60',
                drag && drag.id !== photo.id && drag.over === index && 'ring-4 ring-primary',
              )}
            >
              <PhotoCard photo={photo} index={index} handle={handle(photo, index)} />
            </li>
          ))}
        </ul>
      )}
      {photos.length < MAX && (
        <label
          className={buttonClass(
            photos.length === 0 ? 'primary' : 'outline',
            'relative w-full cursor-pointer has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary',
          )}
        >
          <CameraIcon aria-hidden className="size-5" />
          {t('addPhotos')}
          <input
            type="file"
            accept="image/*"
            multiple
            aria-invalid={problem !== null}
            aria-describedby="photos-error"
            className="absolute inset-0 cursor-pointer opacity-0"
            onChange={({ target }) => {
              add([...(target.files ?? [])]);
              // The same file can be chosen again after it was removed.
              target.value = '';
            }}
          />
        </label>
      )}
      <FormError id="photos-error" text={problem} />
      <p role="status" className="text-sm">
        {hasLeftOut && photos.length === MAX && t('photosLeftOut', { max: MAX })}
      </p>
    </div>
  );
}

function PhotoCard({ photo, index, handle }: { photo: SellPhoto; index: number; handle: object }) {
  const t = useTranslations('sell');
  const { state, controller, dispatch } = useSelling();
  const { id, status, progress, error } = photo;
  const number = index + 1;
  const percent = Math.round(progress * 100);
  const iconButton = 'flex size-tap items-center justify-center';
  return (
    <>
      <div className="relative aspect-square">
        <PhotoPicture photo={photo} alt={t('photo', { number })} />
        {index === 0 && (
          <span className="absolute start-2 top-2 rounded-full bg-primary px-3 py-1 text-xs font-semibold text-primary-text">
            {t('cover')}
          </span>
        )}
        {status !== 'ready' && (
          <div
            className={cn(
              'absolute inset-x-0 bottom-0 p-2 text-xs font-medium',
              status === 'failed' ? 'bg-danger-soft text-danger' : 'bg-surface/90',
            )}
          >
            <p className="flex items-center gap-1">
              {status === 'failed' && <TriangleAlertIcon aria-hidden className="size-4 shrink-0" />}
              {error ? t(`photoErrors.${error}`) : t(`photoStatus.${status}`, { percent })}
            </p>
            {status === 'uploading' && (
              <progress
                aria-label={t('photo', { number })}
                value={percent}
                max={100}
                className="mt-1 block h-1.5 w-full accent-primary"
              />
            )}
          </div>
        )}
        {status === 'ready' && (
          <span className="absolute end-2 top-2 rounded-full bg-success-soft p-1 text-success">
            <CheckIcon role="img" aria-label={t('photoStatus.ready')} className="size-4" />
          </span>
        )}
      </div>
      <div className="flex justify-between">
        {state.photos.length > 1 && (
          <button
            type="button"
            data-handle
            aria-label={t('movePhoto', { number })}
            className={cn(iconButton, '!cursor-grab touch-none')}
            {...handle}
          >
            <GripVerticalIcon aria-hidden className="size-5" />
          </button>
        )}
        {index > 0 && (
          <button
            type="button"
            aria-label={t('makeCover', { number })}
            className={iconButton}
            onClick={() => {
              dispatch({ type: 'photoMoved', id, to: 0 });
            }}
          >
            <StarIcon aria-hidden className="size-5" />
          </button>
        )}
        {status === 'failed' && photo.blob !== null && (
          <button
            type="button"
            aria-label={t('retryPhoto', { number })}
            className={iconButton}
            onClick={() => {
              controller.retryPhoto(id);
            }}
          >
            <RefreshCwIcon aria-hidden className="size-5" />
          </button>
        )}
        <button
          type="button"
          aria-label={t('removePhoto', { number })}
          className={cn(iconButton, 'ms-auto')}
          onClick={() => {
            controller.removePhoto(id);
          }}
        >
          <XIcon aria-hidden className="size-5" />
        </button>
      </div>
    </>
  );
}
