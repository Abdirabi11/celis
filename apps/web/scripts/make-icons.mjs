// The icons of the installed website and of the mobile app, from src/app/icon.svg. Run it after a change of the logo:
//   node apps/web/scripts/make-icons.mjs
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

import sharp from 'sharp';

const root = join(import.meta.dirname, '..');
const out = join(root, 'public/icons');
const svg = await readFile(join(root, 'src/app/icon.svg'), 'utf8');
/** Phones cut maskable icons into circles and other shapes: colour up to the edge, a smaller logo. */
const square = svg.replace(' rx="7"', '');
const maskable = square.replace('<path ', '<path transform="translate(3.2 3.2) scale(.8)" ');

/** Android draws the colour itself and moves the logo over it. */
const foreground = square
  .replace(/<rect [^>]*>/, '')
  .replace('<path ', '<path transform="translate(6.4 6.4) scale(.6)" ');
const mobile = join(root, '../mobile/assets');

await mkdir(out, { recursive: true });
await mkdir(mobile, { recursive: true });
for (const [name, size, source, folder = out] of [
  ['icon-192', 192, svg],
  ['icon-512', 512, svg],
  ['maskable-512', 512, maskable],
  ['apple-touch-icon', 180, square],
  ['icon', 1024, square, mobile],
  ['icon-foreground', 1024, foreground, mobile],
]) {
  await sharp(Buffer.from(source), { density: (72 * size) / 32 })
    .resize(size, size)
    .png({ palette: true })
    .toFile(join(folder, `${name}.png`));
}
