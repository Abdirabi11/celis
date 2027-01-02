import { createHash } from 'node:crypto';

import { LostPhotoError, UnreadablePhotoError } from '@celis/selling/errors';

import { disk } from '../test/phone-files';
import { chosenPhoto, filesLeft, makeCompressor } from '../test/selling';

import { compressPhoto } from './compress';
import { keepFile, photoFile } from './files';

const keep = (name: string) => keepFile(chosenPhoto(name).uri, 'image/jpeg');

beforeEach(() => {
  disk.clear();
});

test('makes a photo at most 1600 pixels long, as WebP of quality 75', async () => {
  const manipulate = makeCompressor(() => 300_000);
  const { blob, sha256 } = await compressPhoto(await keep('one'));
  expect(manipulate).toHaveBeenCalledWith(expect.any(String), { maxWidth: 1600, maxHeight: 1600 });
  expect(blob).toMatchObject({ type: 'image/webp', size: 300_000 });
  const bytes = await photoFile(blob).bytes();
  expect(sha256).toBe(createHash('sha256').update(bytes).digest('hex'));
});

test('never more than 400 KB: first a lower quality, then fewer pixels', async () => {
  const sizes: [number, number][] = [];
  makeCompressor((quality, longEdge) => {
    sizes.push([longEdge, quality]);
    return longEdge === 1600 ? 500_000 : 390_000;
  });
  const { blob } = await compressPhoto(await keep('one'));
  expect(blob.size).toBe(390_000);
  expect(sizes).toEqual([
    [1600, 0.75],
    [1600, 0.65],
    [1600, 0.55],
    [1600, 0.45],
    [1280, 0.75],
  ]);
  // The tries are gone; the chosen photo stays until the draft knows the small one.
  expect([...disk.keys()].filter((uri) => uri.includes('/cache/'))).toEqual([]);
  expect(filesLeft()).toHaveLength(2);
});

test('says whether a photo is broken or gone', async () => {
  const manipulate = makeCompressor();
  const photo = await keep('one');
  manipulate.mockImplementationOnce(() => {
    throw new Error('Cannot decode');
  });
  await expect(compressPhoto(photo)).rejects.toThrow(UnreadablePhotoError);
  disk.clear();
  await expect(compressPhoto(photo)).rejects.toThrow(LostPhotoError);
});
