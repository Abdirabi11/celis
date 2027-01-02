import { UnreadablePhotoError } from '@celis/selling/errors';
import { encodeWithin, targetSize } from '@celis/selling/photos';

/** `CompressedPhoto` of a browser. */
export interface CompressedBlob {
  blob: Blob;
  sha256: string;
}

/**
 * Makes a photo ready for upload. Only its pixels are drawn again, turned upright, so nothing else of
 * the file survives. Works in a worker (OffscreenCanvas) and, for older browsers, in the page.
 */
export async function compressPhoto(file: Blob): Promise<CompressedBlob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch (error) {
    throw new UnreadablePhotoError(error);
  }
  try {
    const blob = await encodeBitmap(bitmap);
    const hash = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
    const sha256 = Array.from(new Uint8Array(hash), (byte) =>
      byte.toString(16).padStart(2, '0'),
    ).join('');
    return { blob, sha256 };
  } finally {
    // 48 MB for a photo of 12 megapixels: not left to the garbage collector.
    bitmap.close();
  }
}

function encodeBitmap(bitmap: ImageBitmap): Promise<Blob> {
  let type = 'image/webp';
  return encodeWithin((longEdge) => {
    const { width, height } = targetSize(bitmap.width, bitmap.height, longEdge);
    const canvas = drawn(bitmap, width, height);
    return Promise.resolve(async (quality) => {
      const blob = await encode(canvas, type, quality);
      if (blob.type === type) return blob;
      // Safari cannot write WebP and answers with a PNG.
      type = 'image/jpeg';
      return encode(canvas, type, quality);
    });
  });
}

type Canvas = OffscreenCanvas | HTMLCanvasElement;

function drawn(bitmap: ImageBitmap, width: number, height: number): Canvas {
  const canvas: Canvas =
    typeof OffscreenCanvas === 'undefined'
      ? Object.assign(document.createElement('canvas'), { width, height })
      : new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d') as
    OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D | null;
  if (!context) throw new Error('No canvas');
  // JPEG has no transparency: without this it would become black.
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, width, height);
  context.imageSmoothingQuality = 'high';
  context.drawImage(bitmap, 0, 0, width, height);
  return canvas;
}

function encode(canvas: Canvas, type: string, quality: number): Promise<Blob> {
  if ('convertToBlob' in canvas) return canvas.convertToBlob({ type, quality });
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('The photo could not be written'));
      },
      type,
      quality,
    );
  });
}
