import { UnreadablePhotoError } from '@celis/selling/errors';

import { compressPhoto } from './compress';

import type { CompressedBlob } from './compress';

export interface CompressRequest {
  id: number;
  file: Blob;
}
export type CompressAnswer = { id: number } & (
  ({ ok: true } & CompressedBlob) | { ok: false; isUnreadable: boolean }
);

/** Without the types of a worker, which do not go together with those of a page. */
const scope = globalThis as unknown as {
  onmessage: (event: MessageEvent<CompressRequest>) => void;
  postMessage: (answer: CompressAnswer) => void;
};

scope.onmessage = ({ data: { id, file } }) => {
  compressPhoto(file).then(
    (photo) => {
      scope.postMessage({ id, ok: true, ...photo });
    },
    (error: unknown) => {
      scope.postMessage({ id, ok: false, isUnreadable: error instanceof UnreadablePhotoError });
    },
  );
};
