import { useState } from 'react';
import { I18nManager, ScrollView, StyleSheet, View } from 'react-native';

import { Text } from '../components/text';
import { colors, radii, space } from '../theme';

import type { ReactNode } from 'react';

/**
 * The page that is in view. In Arabic the first page is on the right and the next one to its left,
 * but phones count the distance from the left all the same.
 */
export function pageAt(offset: number, width: number, count: number, isRtl: boolean): number {
  if (width <= 0) return 0;
  const fromLeft = Math.round(offset / width);
  const page = isRtl ? count - 1 - fromLeft : fromLeft;
  return Math.min(Math.max(page, 0), count - 1);
}

interface PagerProps {
  count: number;
  width: number;
  first?: number;
  /** Turned off while a photo is enlarged: then a finger moves the photo. */
  canSwipe?: boolean;
  onPage?: (page: number) => void;
  /** `isSeen`: the page is in view, or was. Others need not load anything. */
  renderPage: (page: number, isSeen: boolean) => ReactNode;
}

/** Pages next to each other. The swiping is the phone's own, in the direction of the language. */
export function Pager({
  count,
  width,
  first = 0,
  canSwipe = true,
  onPage,
  renderPage,
}: PagerProps) {
  const { isRTL } = I18nManager.getConstants();
  const [page, setPage] = useState(first);
  const [seen, setSeen] = useState<ReadonlySet<number>>(() => new Set([first]));
  const show = (next: number) => {
    if (next === page) return;
    setPage(next);
    if (!seen.has(next)) setSeen(new Set([...seen, next]));
    onPage?.(next);
  };
  return (
    <View style={{ width }}>
      <ScrollView
        testID="pager"
        horizontal
        pagingEnabled
        scrollEnabled={canSwipe}
        showsHorizontalScrollIndicator={false}
        contentOffset={{ x: (isRTL ? count - 1 - first : first) * width, y: 0 }}
        scrollEventThrottle={32}
        onScroll={({ nativeEvent }) => {
          show(pageAt(nativeEvent.contentOffset.x, width, count, isRTL));
        }}
      >
        {Array.from({ length: count }, (_, index) => (
          <View key={index} style={{ width }}>
            {renderPage(index, seen.has(index))}
          </View>
        ))}
      </ScrollView>
      {count > 1 && (
        <View pointerEvents="none" style={styles.number}>
          <Text size="sm" color="primaryText" style={styles.latin}>
            {`${String(page + 1)} / ${String(count)}`}
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  number: {
    position: 'absolute',
    bottom: space(3),
    end: space(3),
    paddingHorizontal: space(3),
    paddingVertical: space(1),
    borderRadius: radii.full,
    backgroundColor: colors.ink,
    opacity: 0.8,
  },
  latin: { writingDirection: 'ltr' },
});
