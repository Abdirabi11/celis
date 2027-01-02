/**
 * The phone writes only pixels when it makes a photo smaller, so there should be nothing to find.
 * But the place where a photo was taken must never leave the phone, so each file is looked through,
 * and whatever is not picture is cut out. Nothing is encoded again.
 */
export function stripMetadata(bytes: Uint8Array): Uint8Array {
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return stripJpeg(bytes);
  if (textAt(bytes, 0) === 'RIFF' && textAt(bytes, 8) === 'WEBP') return stripWebp(bytes);
  return bytes;
}

const textAt = (bytes: Uint8Array, at: number) =>
  String.fromCharCode(...bytes.subarray(at, at + 4));

/** `parts` in place of the whole. The same array when nothing was left out. */
function joined(bytes: Uint8Array, parts: readonly Uint8Array[]): Uint8Array {
  const size = parts.reduce((sum, { length }) => sum + length, 0);
  if (size === bytes.length) return bytes;
  const result = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    result.set(part, at);
    at += part.length;
  }
  return result;
}

const START_OF_SCAN = 0xda;
const COMMENT = 0xfe;
/** APP1 (EXIF, XMP) to APP15, without APP2 (colours) and APP14 (colours of Adobe). */
const isPrivate = (marker: number) =>
  marker === COMMENT || (marker >= 0xe1 && marker <= 0xef && marker !== 0xe2 && marker !== 0xee);

function stripJpeg(bytes: Uint8Array): Uint8Array {
  const parts = [bytes.subarray(0, 2)];
  let at = 2;
  while (at + 4 <= bytes.length && bytes[at] === 0xff) {
    const marker = bytes[at + 1] ?? 0;
    if (marker === START_OF_SCAN) break;
    const end = at + 2 + (((bytes[at + 2] ?? 0) << 8) | (bytes[at + 3] ?? 0));
    if (!isPrivate(marker)) parts.push(bytes.subarray(at, end));
    at = end;
  }
  parts.push(bytes.subarray(at));
  return joined(bytes, parts);
}

const EXIF_FLAG = 0x08;
const XMP_FLAG = 0x04;

function stripWebp(bytes: Uint8Array): Uint8Array {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const parts = [bytes.subarray(0, 12)];
  for (let at = 12; at + 8 <= bytes.length;) {
    const length = view.getUint32(at + 4, true);
    // Filled up to an even number.
    const end = Math.min(at + 8 + length + (length % 2), bytes.length);
    const name = textAt(bytes, at);
    if (name !== 'EXIF' && name !== 'XMP ') parts.push(bytes.subarray(at, end));
    at = end;
  }
  const result = joined(bytes, parts);
  if (result === bytes) return bytes;
  new DataView(result.buffer).setUint32(4, result.length - 8, true);
  // The header says which parts there are.
  if (textAt(result, 12) === 'VP8X') result[20] = (result[20] ?? 0) & ~(EXIF_FLAG | XMP_FLAG);
  return result;
}
