import type { UploadContentType } from '@celis/contracts';

const HEIC_BRANDS = new Set(['heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1']);

/**
 * The real format, from the file's first bytes. null when it is not one of the
 * accepted image formats: file names and Content-Type headers prove nothing.
 */
export function detectImageFormat(file: Buffer): UploadContentType | null {
  const ascii = (start: number, end: number) => file.toString('latin1', start, end);
  if (file.length < 12) return null;
  if (file[0] === 0xff && file[1] === 0xd8 && file[2] === 0xff) return 'image/jpeg';
  if (ascii(0, 8) === '\x89PNG\r\n\x1a\n') return 'image/png';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
  if (ascii(4, 8) === 'ftyp' && HEIC_BRANDS.has(ascii(8, 12))) return 'image/heic';
  return null;
}
