import type { ListingBody } from './form.js';
import type { PhotoFile } from './photos.js';

/** The parts of a listing that change. */
export interface ListingState {
  id: string;
  status: 'draft' | 'pending_review' | 'active' | 'rejected' | 'sold' | 'expired' | 'removed';
  title: string;
  updatedAt: string;
  rejectionReason: string | null;
}
export interface MediaState {
  id: string;
  status: 'uploading' | 'processing' | 'ready' | 'rejected';
  rejectionReason: string | null;
  url: string | null;
}
export interface UploadTicket {
  mediaId: string;
  status: 'uploading' | 'processing' | 'ready';
  uploadUrl: string | null;
  headers: Record<string, string>;
}

export interface SellingApi {
  create: (key: string, listing: ListingBody) => Promise<ListingState>;
  update: (id: string, changes: Partial<ListingBody>) => Promise<ListingState>;
  publish: (id: string) => Promise<ListingState>;
  get: (id: string) => Promise<ListingState>;
  remove: (id: string) => Promise<void>;
  uploadUrl: (file: {
    contentType: string;
    bytes: number;
    sha256: string;
  }) => Promise<UploadTicket>;
  /** Straight to the storage. Rejects with an UploadError. */
  put: (
    ticket: UploadTicket,
    file: PhotoFile,
    options: { onProgress: (share: number) => void; signal: AbortSignal },
  ) => Promise<void>;
  complete: (mediaId: string) => Promise<MediaState>;
  media: (mediaId: string) => Promise<MediaState>;
}
