import { describe, expect, it } from 'vitest';

import { CARD_BOX, fitWithin, FULL_BOX, THUMB_BOX } from './sizing.js';

describe('fitWithin', () => {
  it.each([
    ['landscape 4:3', 4000, 3000, 1080, 810],
    ['square', 3000, 3000, 1080, 1080],
    ['portrait 3:4 still gets the full width', 3000, 4000, 1080, 1440],
    ['tall 9:16 is held by the height', 2160, 3840, 810, 1440],
    ['exact fit', 1080, 1440, 1080, 1440],
    ['small images are not enlarged', 48, 36, 48, 36],
    ['extreme panorama keeps at least 1 px', 20_000, 5, 1080, 1],
  ])('%s', (_name, width, height, w, h) => {
    expect(fitWithin({ width, height }, FULL_BOX)).toEqual({ width: w, height: h });
  });

  it('uses 200, 400 and 1080 px wide variants', () => {
    expect([THUMB_BOX, CARD_BOX, FULL_BOX].map((box) => box.width)).toEqual([200, 400, 1080]);
  });
});
