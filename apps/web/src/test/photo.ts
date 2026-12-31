import sharp from 'sharp';

/** The same shapes for the same seed. */
function random(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
    return state / 2_147_483_648;
  };
}

/**
 * A photo like those of a phone: 12 megapixels, about 4 MB, large shapes with fine detail and sensor
 * noise, and EXIF with the place it was taken at. Another seed is another picture.
 */
export async function phonePhoto(
  seed: number,
  { width = 4000, height = 3000, quality = 90, noise = 10, detail = 650 } = {},
): Promise<Buffer> {
  const next = random(seed);
  const size = { width, height, channels: 3 } as const;
  /** Random colours of `cells` × `cells`, blown up to the size of the photo. */
  const layer = (cells: number, contrast: number) =>
    sharp(
      Buffer.from(
        Array.from({ length: cells * cells * 3 }, () => 128 + (next() - 0.5) * 2 * contrast),
      ),
      { raw: { width: cells, height: cells, channels: 3 } },
    )
      .resize(width, height, { fit: 'fill', kernel: 'cubic' })
      .raw()
      .toBuffer();
  // One after the other: each layer has 36 MB.
  const shapes = await layer(6, 120);
  const texture = await layer(detail, 110);
  return sharp(shapes, { raw: size })
    .composite([
      { input: texture, raw: size, blend: 'soft-light' },
      {
        input: {
          create: {
            ...size,
            background: '#808080',
            noise: { type: 'gaussian', mean: 128, sigma: noise },
          },
        },
        blend: 'overlay',
      },
    ])
    .withExif({
      IFD0: { Make: 'Tecno', Model: 'Spark 10' },
      IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '2/1 2/1 0/1', GPSLongitudeRef: 'E' },
    })
    .jpeg({ quality })
    .toBuffer();
}
