/** Blueprint §1.4: at most 1600 px, quality about 0.75, no EXIF (it has the place of the photo). */
export const PHOTO_LONG_EDGE = 1600;
/** Upper end of "250–400 KB". KB are 1,000 bytes, as in ADR-0007. */
export const PHOTO_MAX_BYTES = 400_000;
/** Only for pictures with so much detail that 0.75 is too large. */
const QUALITIES = [0.75, 0.65, 0.55, 0.45] as const;
const SMALLER = 0.8;

export interface CompressedPhoto {
  blob: Blob;
  /** Lower-case hex, of the bytes that are uploaded. */
  sha256: string;
}

/** The browser cannot read the file: no photo, damaged, or HEIC outside Safari. */
export class UnreadablePhotoError extends Error {
  constructor(cause?: unknown) {
    super('This file cannot be read as a photo', { cause });
    this.name = 'UnreadablePhotoError';
  }
}

export function targetSize(width: number, height: number, longEdge = PHOTO_LONG_EDGE) {
  const scale = Math.min(1, longEdge / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/**
 * Makes a photo ready for upload. Only its pixels are drawn again, turned upright, so nothing else of
 * the file survives. Works in a worker (OffscreenCanvas) and, for older browsers, in the page.
 */
export async function compressPhoto(file: Blob): Promise<CompressedPhoto> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch (error) {
    throw new UnreadablePhotoError(error);
  }
  try {
    const blob = await encodeWithin(bitmap);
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

/** The best quality that fits. If even the lowest is too large, the picture gets smaller. */
async function encodeWithin(bitmap: ImageBitmap): Promise<Blob> {
  let type = 'image/webp';
  for (let longEdge = PHOTO_LONG_EDGE; ; longEdge = Math.round(longEdge * SMALLER)) {
    const { width, height } = targetSize(bitmap.width, bitmap.height, longEdge);
    const canvas = drawn(bitmap, width, height);
    let blob: Blob | undefined;
    for (const quality of QUALITIES) {
      blob = await encode(canvas, type, quality);
      if (blob.type !== type) {
        // Safari cannot write WebP and answers with a PNG.
        type = 'image/jpeg';
        blob = await encode(canvas, type, quality);
      }
      if (blob.size <= PHOTO_MAX_BYTES) return blob;
    }
    if (blob && longEdge < 400) return blob;
  }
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
