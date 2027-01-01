import { isLocale } from '@celis/i18n';

const BASE = 'https://celis.invalid';

/** `/so/login` → `{ locale: 'so', path: '/login' }`; null without a known language. */
export function splitLocale(pathname: string) {
  const [, locale = '', ...rest] = pathname.split('/');
  return isLocale(locale) ? { locale, path: `/${rest.join('/')}` } : null;
}

/** Pages that need a sign-in. */
export const isPrivatePath = (path: string) => /^\/(account|me|post)(\/|$)/.test(path);

/** Public pages that look different for somebody signed in. */
export const readsSession = (path: string) => /^\/(listing|u)\//.test(path);

/** Public pages without a shared copy: they depend on the address or on the city that was chosen. */
export const isMadePerVisit = (path: string) => path === '/' || path === '/search';

/** Where to go after signing in: only pages of this app, everything else becomes `fallback`. */
export function safeNextPath(value: unknown, fallback: string): string {
  if (typeof value !== 'string' || !value.startsWith('/')) return fallback;
  if (!URL.canParse(value, BASE)) return fallback;
  const url = new URL(value, BASE);
  const page = splitLocale(url.pathname);
  if (url.origin !== BASE || !page || /^\/(login|auth)(\/|$)/.test(page.path)) return fallback;
  return url.pathname + url.search;
}
