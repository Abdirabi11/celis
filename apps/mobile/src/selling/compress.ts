import { CryptoDigestAlgorithm, digest } from 'expo-crypto';
import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import { LostPhotoError, UnreadablePhotoError } from '@celis/selling/errors';
import { encodeWithin } from '@celis/selling/photos';
import type { CompressedPhoto, Compressor, PhotoFile } from '@celis/selling/photos';

import { keepFile, photoFile, photoUri } from './files';
import { stripMetadata } from './strip-metadata';

const TYPE = 'image/webp';

const hex = (buffer: ArrayBuffer) =>
  Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, '0')).join('');

const deleteQuietly = (file: File) => {
  try {
    file.delete();
  } catch {
    // In the cache: the phone deletes it some day.
  }
};

/** Draws the photo again, smaller and upright. */
async function shrink(source: PhotoFile): Promise<File> {
  const tried: File[] = [];
  try {
    const best = await encodeWithin(async (longEdge) => {
      // Already smaller while it is decoded: whole, a photo of 12 megapixels needs 48 MB.
      const image = await ImageManipulator.manipulate(photoUri(source), {
        maxWidth: longEdge,
        maxHeight: longEdge,
      }).renderAsync();
      return async (quality) => {
        const { uri } = await image.saveAsync({ compress: quality, format: SaveFormat.WEBP });
        const file = new File(uri);
        tried.push(file);
        return file;
      };
    });
    tried.filter((file) => file !== best).forEach(deleteQuietly);
    return best;
  } catch (error) {
    tried.forEach(deleteQuietly);
    throw new UnreadablePhotoError(error);
  }
}

export async function compressPhoto(source: PhotoFile): Promise<CompressedPhoto> {
  if (!photoFile(source).exists) throw new LostPhotoError();
  const file = await shrink(source);
  const bytes = await file.bytes();
  const clean = stripMetadata(bytes);
  if (clean !== bytes) await file.write(clean);
  const sha256 = hex(await digest(CryptoDigestAlgorithm.SHA256, new Uint8Array(clean)));
  return { blob: await keepFile(file.uri, TYPE), sha256 };
}

export const phoneCompressor: Compressor = { compress: compressPhoto, close: () => undefined };
