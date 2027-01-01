/** Kept in this browser by the service worker. A new number throws the old content away. */
export const CACHES = {
  /** Scripts, styles and fonts: their names change with their content. */
  assets: 'celis-assets-v1',
  /** Pages that are the same for everybody, and the offline page. */
  pages: 'celis-pages-v1',
  /** Pages of one account. Deleted when somebody signs in or out: people share phones. */
  account: 'celis-account-v1',
} as const;
export type CacheNames = typeof CACHES;
