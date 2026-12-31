/** Choices of this browser that need no account. Readable by scripts, and never personal. */
export const CITY_COOKIE = 'celis_city';
/** `1`: photos load only when tapped (blueprint §1.4). */
export const LOW_DATA_COOKIE = 'celis_low_data';

/** For a year. An empty value forgets the choice. */
export function setPreference(name: string, value: string): void {
  const maxAge = value === '' ? 0 : 365 * 24 * 3600;
  document.cookie = `${name}=${value}; path=/; max-age=${String(maxAge)}; samesite=lax`;
}
