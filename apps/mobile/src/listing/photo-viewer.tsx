import { Image } from 'expo-image';
import { useState } from 'react';
import { Animated, Modal, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';

import { Icon } from '../components/icon';
import { colors, logical, radii, space, tapTarget } from '../theme';

import { Pager } from './pager';
import { createZoomGesture } from './zoom-gesture';

import type { ListingPhoto } from './gallery';

interface PhotoViewerProps {
  photos: ListingPhoto[];
  first: number;
  onClose: () => void;
}

/** One photo fills the screen and can be enlarged with two fingers or two taps. */
export function PhotoViewer({ photos, first, onClose }: PhotoViewerProps) {
  const t = useTranslations();
  const { top } = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [isZoomed, setIsZoomed] = useState(false);
  return (
    <Modal animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View accessibilityViewIsModal style={styles.screen}>
        <Pager
          count={photos.length}
          width={width}
          first={first}
          canSwipe={!isZoomed}
          renderPage={(page, isSeen) => {
            const photo = photos[page];
            return photo ? (
              <ZoomablePhoto
                url={isSeen ? photo.variants.full.url : null}
                label={t('listing.photoOf', { number: page + 1, count: photos.length })}
                size={{ width, height }}
                onZoom={setIsZoomed}
              />
            ) : null;
          }}
        />
        <Pressable
          testID="close-photo"
          accessibilityRole="button"
          accessibilityLabel={t('actions.close')}
          onPress={onClose}
          style={[styles.close, { top: top + space(2) }]}
        >
          <Icon name="close" />
        </Pressable>
      </View>
    </Modal>
  );
}

interface ZoomablePhotoProps {
  url: string | null;
  label: string;
  size: { width: number; height: number };
  onZoom: (isZoomed: boolean) => void;
}

function ZoomablePhoto({ url, label, size, onZoom }: ZoomablePhotoProps) {
  // Once: the app does not turn to landscape, and `onZoom` only sets a state.
  const [{ panHandlers, transform, tap }] = useState(() => createZoomGesture(size, onZoom));
  return (
    <View style={[size, styles.frame]} {...panHandlers}>
      <Pressable
        accessibilityRole="image"
        accessibilityLabel={label}
        onPress={() => {
          tap(Date.now());
        }}
      >
        <Animated.View style={[size, { transform }]}>
          <Image source={url} contentFit="contain" cachePolicy="memory-disk" style={logical.fill} />
        </Animated.View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.ink },
  frame: { overflow: 'hidden' },
  close: {
    position: 'absolute',
    end: space(3),
    width: tapTarget,
    height: tapTarget,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.full,
    backgroundColor: colors.surface,
  },
});
