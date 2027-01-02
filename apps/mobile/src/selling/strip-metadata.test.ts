import sharp from 'sharp';

import { stripMetadata } from './strip-metadata';

import type { Sharp } from 'sharp';

/** What a phone writes into a photo: its model, and where it was taken. */
const PRIVATE = {
  IFD0: { Model: 'TECNO KI5k', Copyright: 'Asha' },
  IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '2/1 2/1 0/1', GPSLongitudeRef: 'E' },
};
const plain = () =>
  sharp({
    create: { width: 64, height: 48, channels: 3, background: { r: 10, g: 120, b: 200 } },
  });
const XMP = '<x:xmpmeta xmlns:x="adobe:ns:meta/"><secret>Hodan</secret></x:xmpmeta>';
const bytesOf = async (image: Sharp) => new Uint8Array(await image.toBuffer());
const pixels = (bytes: Uint8Array) => sharp(bytes).raw().toBuffer();

describe.each(['jpeg', 'webp'] as const)('%s', (format) => {
  test('takes out where and with what a photo was taken, and keeps the picture', async () => {
    const photo = await bytesOf(plain().withExif(PRIVATE).withXmp(XMP).toFormat(format));
    expect(Buffer.from(photo).includes('TECNO')).toBe(true);
    expect(Buffer.from(photo).includes('Hodan')).toBe(true);

    const clean = stripMetadata(photo);
    expect(Buffer.from(clean).includes('TECNO')).toBe(false);
    expect(Buffer.from(clean).includes('Hodan')).toBe(false);
    const { exif, xmp, width, height } = await sharp(clean).metadata();
    expect({ exif, xmp, width, height }).toEqual({
      exif: undefined,
      xmp: undefined,
      width: 64,
      height: 48,
    });
    expect(await pixels(clean)).toEqual(await pixels(photo));
  });

  test('leaves a clean photo as it is', async () => {
    const photo = await bytesOf(plain().toFormat(format));
    expect(stripMetadata(photo)).toBe(photo);
  });
});

test('does not touch what it does not know, and survives a broken file', () => {
  const text = new TextEncoder().encode('not a photo');
  expect(stripMetadata(text)).toBe(text);
  expect(stripMetadata(new Uint8Array())).toHaveLength(0);
  expect(() => stripMetadata(new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff]))).not.toThrow();
  expect(() => stripMetadata(new TextEncoder().encode('RIFF1234WEBPEXIF'))).not.toThrow();
});
