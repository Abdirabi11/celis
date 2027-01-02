// Writes assets/icons: the icons of the website (Lucide, ISC licence) as small white pictures, which
// the app colours itself. A library would bring native code and thousands of icons along.
//   pnpm --filter @celis/mobile run icons
import { mkdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

import sharp from 'sharp';

/** Ours → Lucide's. The second part are the values of `categories.icon`. */
const ICONS = {
  back: 'arrow-left',
  ban: 'ban',
  check: 'badge-check',
  chevron: 'chevron-down',
  clock: 'clock',
  close: 'x',
  done: 'circle-check',
  down: 'arrow-down',
  filters: 'sliders-horizontal',
  flag: 'flag',
  heart: 'heart',
  images: 'images',
  person: 'user-round',
  pin: 'map-pin',
  plus: 'plus',
  refresh: 'refresh-cw',
  refused: 'circle-x',
  search: 'search',
  share: 'share-2',
  shield: 'shield-check',
  star: 'star',
  trash: 'trash-2',
  up: 'arrow-up',
  warning: 'triangle-alert',
  whatsapp: 'message-circle',

  book: 'book',
  briefcase: 'briefcase',
  camera: 'camera',
  headphones: 'headphones',
  home: 'house',
  keyboard: 'keyboard',
  laptop: 'laptop',
  monitor: 'monitor',
  phone: 'phone',
  shirt: 'shirt',
  smartphone: 'smartphone',
  sofa: 'sofa',
  sparkles: 'sparkles',
  speaker: 'speaker',
  sun: 'sun',
  tablet: 'tablet',
  tag: 'tag',
  tv: 'tv',
  utensils: 'utensils',
};
const SIZE = 24;

const source = dirname(createRequire(import.meta.url).resolve('lucide-static/package.json'));
const target = join(import.meta.dirname, '../assets/icons');
await mkdir(target, { recursive: true });

async function write(name, svg) {
  const white = Buffer.from(svg.replaceAll('currentColor', '#fff'));
  for (const scale of [1, 2, 3]) {
    await sharp(white, { density: 72 * scale * 2 })
      .resize(SIZE * scale)
      .png({ palette: true, compressionLevel: 9 })
      .toFile(join(target, `${name}${scale === 1 ? '' : `@${String(scale)}x`}.png`));
  }
}

for (const [name, file] of Object.entries(ICONS)) {
  const svg = await readFile(join(source, 'icons', `${file}.svg`), 'utf8');
  await write(name, svg);
  // Saved listings.
  if (name === 'heart') await write('heart-full', svg.replace('fill="none"', 'fill="#fff"'));
}
