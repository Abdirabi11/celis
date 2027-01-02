import { useState } from 'react';
import { Pressable, useWindowDimensions } from 'react-native';
import { useTranslations } from 'use-intl';

import type { Schemas } from '@celis/api-client';

import { Photo } from '../components/photo';
import { useLowData } from '../lib/low-data';

import { Pager } from './pager';
import { PhotoViewer } from './photo-viewer';

export type ListingPhoto = Schemas['ListingDetail']['photos'][number];

/** Each photo loads when it comes into view, not before: up to 120 KB each. */
export function Gallery({ photos, title }: { photos: ListingPhoto[]; title: string }) {
  const t = useTranslations();
  const { width } = useWindowDimensions();
  const [isLowData] = useLowData();
  const [opened, setOpened] = useState<number | null>(null);
  return (
    <>
      <Pager
        count={photos.length}
        width={width}
        renderPage={(page, isSeen) => {
          const photo = photos[page];
          if (!photo) return null;
          return (
            <Pressable
              testID={`photo-${String(page + 1)}`}
              accessibilityRole="imagebutton"
              accessibilityLabel={t('listing.photoOf', {
                number: page + 1,
                count: photos.length,
              })}
              accessibilityHint={t('mobile.openPhoto', { number: page + 1 })}
              onPress={() => {
                setOpened(page);
              }}
            >
              <Photo
                url={isSeen ? photo.variants.full.url : null}
                blurhash={photo.blurhash}
                title={title}
                isLowData={isLowData}
                contentFit="contain"
                style={{ width, height: width }}
              />
            </Pressable>
          );
        }}
      />
      {opened !== null && (
        <PhotoViewer
          photos={photos}
          first={opened}
          onClose={() => {
            setOpened(null);
          }}
        />
      )}
    </>
  );
}
