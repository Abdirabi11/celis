import { crc32, deflateSync } from 'node:zlib';

import { decode } from 'blurhash';

/** Pixels per side. The browser blurs them when it makes the picture larger. */
const SIZE = 4;

function chunk(type: string, data: Buffer): Buffer {
  const content = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const [length, checksum] = [Buffer.alloc(4), Buffer.alloc(4)];
  length.writeUInt32BE(data.length);
  checksum.writeUInt32BE(crc32(content));
  return Buffer.concat([length, content, checksum]);
}

/**
 * A BlurHash as a PNG of about 100 bytes in a data URL. Made here and not in the browser: it is
 * there before any script, and needs none.
 */
export function placeholderOf(blurhash: string | null): string | null {
  if (blurhash === null) return null;
  let pixels: Uint8ClampedArray;
  try {
    pixels = decode(blurhash, SIZE, SIZE);
  } catch {
    return null;
  }
  const rows = Buffer.concat(
    Array.from({ length: SIZE }, (_, y) => {
      const row = pixels.subarray(y * SIZE * 4, (y + 1) * SIZE * 4);
      // Without transparency; the 0 says that the row is not filtered.
      return Buffer.from([0, ...row.filter((_value, i) => i % 4 !== 3)]);
    }),
  );
  const header = Buffer.alloc(13);
  header.writeUInt32BE(SIZE, 0);
  header.writeUInt32BE(SIZE, 4);
  header.set([8, 2], 8); // 8 bits per channel, RGB
  const png = Buffer.concat([
    Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  return `data:image/png;base64,${png.toString('base64')}`;
}
