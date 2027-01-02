/** How a photo is enlarged and moved. Plain numbers, so that it can be tested without a phone. */
export interface Zoom {
  scale: number;
  /** Distance of the photo's middle from the middle of the frame. */
  x: number;
  y: number;
}
interface Point {
  pageX: number;
  pageY: number;
}
interface Size {
  width: number;
  height: number;
}

export const NO_ZOOM: Zoom = { scale: 1, x: 0, y: 0 };
/** Photos have at most 1080 pixels: more would only show blur. */
const MAX_SCALE = 4;
const TAP_SCALE = 2.5;

const between = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

/** The photo keeps covering the frame: no empty edges. */
export function fit({ scale, x, y }: Zoom, { width, height }: Size): Zoom {
  const next = between(scale, 1, MAX_SCALE);
  const [maxX, maxY] = [((next - 1) * width) / 2, ((next - 1) * height) / 2];
  // `+ 0` turns -0 into 0.
  return { scale: next, x: between(x, -maxX, maxX) + 0, y: between(y, -maxY, maxY) + 0 };
}

const middle = (a: Point, b: Point) => ({ x: (a.pageX + b.pageX) / 2, y: (a.pageY + b.pageY) / 2 });
const distance = (a: Point, b: Point) => Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY);

/** Where the fingers began, and what the photo looked like then. */
export interface Grip {
  fingers: readonly Point[];
  zoom: Zoom;
}

/** One finger moves, two enlarge around the point between them. */
export function follow(grip: Grip, now: readonly Point[], size: Size): Zoom {
  const { zoom, fingers } = grip;
  const [a, b] = fingers;
  const [c, d] = now;
  if (!a || !c) return zoom;
  if (!b || !d) {
    return fit({ ...zoom, x: zoom.x + c.pageX - a.pageX, y: zoom.y + c.pageY - a.pageY }, size);
  }
  const scale = between((zoom.scale * distance(c, d)) / Math.max(distance(a, b), 1), 1, MAX_SCALE);
  const [from, to] = [middle(a, b), middle(c, d)];
  const grown = scale / zoom.scale;
  // The part of the photo between the fingers stays between them.
  const [fromX, fromY] = [from.x - size.width / 2, from.y - size.height / 2];
  return fit(
    {
      scale,
      x: to.x - size.width / 2 - (fromX - zoom.x) * grown,
      y: to.y - size.height / 2 - (fromY - zoom.y) * grown,
    },
    size,
  );
}

/** Two quick taps: in, or out again. */
export const toggleZoom = ({ scale }: Zoom): Zoom =>
  scale > 1 ? NO_ZOOM : { ...NO_ZOOM, scale: TAP_SCALE };
