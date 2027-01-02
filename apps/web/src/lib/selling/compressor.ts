import { UnreadablePhotoError } from '@celis/selling/errors';
import type { Compressor } from '@celis/selling/photos';

import { compressPhoto } from './compress';

import type { CompressAnswer, CompressRequest } from './compress.worker';

/**
 * Compresses in a worker, so that the page keeps answering. Starts it at once: later the phone may be
 * offline. Where that is not possible, or a worker cannot draw, the page does it.
 */
export function createCompressor(): Compressor {
  const open = new Map<number, (answer: CompressAnswer | null) => void>();
  let last = 0;
  let worker: Worker | null = null;
  const giveUp = () => {
    worker?.terminate();
    worker = null;
    for (const answer of open.values()) answer(null);
    open.clear();
  };
  if (typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined') {
    try {
      worker = new Worker(new URL('./compress.worker.ts', import.meta.url), { type: 'module' });
      worker.onerror = giveUp;
      worker.onmessage = ({ data }: MessageEvent<CompressAnswer>) => {
        open.get(data.id)?.(data);
        open.delete(data.id);
      };
    } catch {
      worker = null;
    }
  }
  return {
    async compress(photo) {
      // In a browser, a photo is always a Blob.
      const file = photo as Blob;
      const current = worker;
      if (current) {
        const answer = await new Promise<CompressAnswer | null>((resolve) => {
          const id = ++last;
          open.set(id, resolve);
          current.postMessage({ id, file } satisfies CompressRequest);
        });
        if (answer?.ok) return { blob: answer.blob, sha256: answer.sha256 };
        if (answer?.isUnreadable) throw new UnreadablePhotoError();
      }
      return compressPhoto(file);
    },
    close: giveUp,
  };
}
