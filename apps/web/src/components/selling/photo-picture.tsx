'use client';

import { ImageIcon } from 'lucide-react';

import type { SellPhoto } from '@celis/selling/machine';

const addresses = new WeakMap<Blob, string>();
/** Kept until the page is closed: at most a few MB, which the draft holds in memory anyway. */
function addressOf(blob: Blob): string {
  const address = addresses.get(blob) ?? URL.createObjectURL(blob);
  addresses.set(blob, address);
  return address;
}

export function PhotoPicture({ photo, alt }: { photo: SellPhoto; alt: string }) {
  const src = photo.blob ? addressOf(photo.blob as Blob) : photo.url;
  if (src === null) {
    return (
      <span className="flex size-full items-center justify-center bg-line text-ink-muted">
        <ImageIcon role="img" aria-label={alt} className="size-8" />
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- From this phone, or ready-made from the CDN
    <img
      src={src}
      alt={alt}
      draggable={false}
      decoding="async"
      className="size-full object-cover"
    />
  );
}
