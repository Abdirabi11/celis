export interface Size {
  width: number;
  height: number;
}

/**
 * Largest size of each variant. Width is the nominal one (srcset picks by
 * width); 4:3 portrait photos still reach it, taller ones are held by the height.
 */
const box = (width: number): Size => ({ width, height: Math.round((width * 4) / 3) });
export const THUMB_BOX = box(200);
export const CARD_BOX = box(400);
export const FULL_BOX = box(1080);

/** Scales down to fit, keeping the proportions. Never enlarges; never below 1 px. */
export function fitWithin(size: Size, limit: Size): Size {
  const scale = Math.min(1, limit.width / size.width, limit.height / size.height);
  return {
    width: Math.max(1, Math.round(size.width * scale)),
    height: Math.max(1, Math.round(size.height * scale)),
  };
}
