const ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}(?=-|$)/i;

/**
 * `/listing/{id}-{words of the title}`, without the language. Only the ID counts: links keep working
 * when the title changes, and messages of the API leave the words out. Latin letters only: others
 * become long codes when somebody shares the link.
 */
export function listingPath(id: string, title: string): string {
  const words = title
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 60)
    .replace(/^-+|-+$/g, '');
  return `/listing/${words === '' ? id : `${id}-${words}`}`;
}

/** The ID in the last part of the address; null when there is none. */
export const listingIdOf = (part: string): string | null =>
  ID.exec(part)?.[0].toLowerCase() ?? null;

/** For a path without the language. null: another page. */
export const listingIdInPath = (path: string): string | null => {
  const part = /^\/listing\/([^/]+)\/?$/.exec(path)?.[1];
  return part === undefined ? null : listingIdOf(part);
};
