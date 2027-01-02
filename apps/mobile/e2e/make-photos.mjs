// Writes three photos of 12 megapixels, as large as those of a phone's camera, for post.yaml:
//   node apps/mobile/e2e/make-photos.mjs
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

import sharp from 'sharp';

const [WIDTH, HEIGHT] = [4000, 3000];
const folder = join(import.meta.dirname, 'photos');
await mkdir(folder, { recursive: true });

for (const [i, background] of ['#b5651d', '#2e6f95', '#4f7942'].entries()) {
  const noise = await sharp({
    create: {
      width: WIDTH,
      height: HEIGHT,
      channels: 3,
      background,
      noise: { type: 'gaussian', mean: 128, sigma: 22 },
    },
  })
    .png()
    .toBuffer();
  const shape = Buffer.from(
    `<svg width="${WIDTH}" height="${HEIGHT}"><rect x="${500 + i * 300}" y="700" width="2000" height="1500" rx="90" fill="${background}" opacity="0.85"/></svg>`,
  );
  const { size } = await sharp(noise)
    .composite([{ input: shape }])
    // A place, as phones write it: it must not reach the server.
    .withExif({
      IFD0: { Model: 'Celis test' },
      IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '2/1 2/1 0/1' },
    })
    .jpeg({ quality: 88 })
    .toFile(join(folder, `photo-${i + 1}.jpg`));
  process.stdout.write(`photo-${i + 1}.jpg: ${(size / 1e6).toFixed(1)} MB\n`);
}
