/** Blueprint §1.4: at most 1600 px, quality about 0.75, no EXIF (it has the place of the photo). */
export const PHOTO_LONG_EDGE = 1600;
/** Upper end of "250–400 KB". KB are 1,000 bytes, as in ADR-0007. */
export const PHOTO_MAX_BYTES = 400_000;
/** Only for pictures with so much detail that 0.75 is too large. */
const QUALITIES = [0.75, 0.65, 0.55, 0.45] as const;
const SMALLER = 0.8;
const SMALLEST_EDGE = 400;

/** A photo on this device: a Blob in browsers, the name of a file in the app. */
export interface PhotoFile {
  readonly type: string;
  readonly size: number;
  readonly name?: string;
}

export interface CompressedPhoto {
  blob: PhotoFile;
  /** Lower-case hex, of the bytes that are uploaded. */
  sha256: string;
}

export interface Compressor {
  /** Rejects with an UnreadablePhotoError when the file is no photo. */
  compress: (file: PhotoFile) => Promise<CompressedPhoto>;
  close: () => void;
}

export function targetSize(width: number, height: number, longEdge = PHOTO_LONG_EDGE) {
  const scale = Math.min(1, longEdge / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** The best quality that fits. If even the lowest is too large, the picture gets smaller. */
export async function encodeWithin<File extends { size: number }>(
  resize: (longEdge: number) => Promise<(quality: number) => Promise<File>>,
): Promise<File> {
  for (let longEdge = PHOTO_LONG_EDGE; ; longEdge = Math.round(longEdge * SMALLER)) {
    const encode = await resize(longEdge);
    let file: File | undefined;
    for (const quality of QUALITIES) {
      file = await encode(quality);
      if (file.size <= PHOTO_MAX_BYTES) return file;
    }
    if (file && longEdge < SMALLEST_EDGE) return file;
  }
}
