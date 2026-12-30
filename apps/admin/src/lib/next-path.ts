const BASE = 'https://admin.invalid';

/** Where to go after signing in: only pages of this app, everything else becomes `/`. */
export function safeNextPath(value: unknown): string {
  if (typeof value !== 'string' || !value.startsWith('/')) return '/';
  try {
    const url = new URL(value, BASE);
    if (url.origin !== BASE || /^\/(login|api)(\/|$)/.test(url.pathname)) return '/';
    // Again without the origin: `/.//evil.example` would become `//evil.example`.
    return url.pathname.startsWith('//') ? '/' : url.pathname + url.search;
  } catch {
    return '/';
  }
}
