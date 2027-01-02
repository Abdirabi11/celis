import { Animated, PanResponder } from 'react-native';

import { fit, follow, NO_ZOOM, toggleZoom } from './zoom';

import type { Grip, Zoom } from './zoom';
import type { GestureResponderEvent } from 'react-native';

const DOUBLE_TAP_MS = 300;

/**
 * Enlarging one photo, with React Native's own touch handling: a gesture library would bring native
 * code for this alone. The photo moves without drawing the screen again (`Animated.Value.setValue`).
 */
export function createZoomGesture(
  size: { width: number; height: number },
  onZoom: (isZoomed: boolean) => void,
) {
  const [scale, x, y] = [new Animated.Value(1), new Animated.Value(0), new Animated.Value(0)];
  let zoom: Zoom = NO_ZOOM;
  let grip: Grip | null = null;
  let lastTap = Number.NEGATIVE_INFINITY;

  const show = (next: Zoom) => {
    zoom = next;
    scale.setValue(next.scale);
    x.setValue(next.x);
    y.setValue(next.y);
  };
  // Two fingers, or an enlarged photo. One finger on a whole photo swipes to the next.
  const isMine = ({ nativeEvent }: GestureResponderEvent) =>
    nativeEvent.touches.length > 1 || zoom.scale > 1;
  const end = () => {
    grip = null;
    onZoom(zoom.scale > 1);
  };
  const { panHandlers } = PanResponder.create({
    onMoveShouldSetPanResponderCapture: isMine,
    onMoveShouldSetPanResponder: isMine,
    onPanResponderTerminationRequest: () => false,
    onPanResponderMove: ({ nativeEvent: { touches } }) => {
      const fingers = touches.map(({ pageX, pageY }) => ({ pageX, pageY }));
      // A finger more or less: a new beginning, or the photo would jump.
      if (grip?.fingers.length !== fingers.length) grip = { fingers, zoom };
      show(fit(follow(grip, fingers, size), size));
    },
    onPanResponderRelease: end,
    onPanResponderTerminate: end,
  });
  return {
    panHandlers,
    transform: [{ translateX: x }, { translateY: y }, { scale }],
    /** `time` in milliseconds. */
    tap: (time: number) => {
      const isDouble = time - lastTap < DOUBLE_TAP_MS;
      lastTap = isDouble ? Number.NEGATIVE_INFINITY : time;
      if (!isDouble) return;
      show(toggleZoom(zoom));
      onZoom(zoom.scale > 1);
    },
  };
}
