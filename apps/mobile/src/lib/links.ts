import { listingIdOf } from '@celis/contracts/listing-url';

/**
 * Links that open the app, as a path of ours. Listings are at `https://<website>/so/listing/<id>-<title>`
 * and `celis://listing/<id>`. The sign-in email has
 * `https://<website>/auth/email#token=…`, the app's own form is `celis://auth/verify#token=…`.
 */
export function toAppPath(url: string): string {
  const part = /\/(?:(?:so|en|ar)\/)?listing\/([^/?#]+)/.exec(url.split(/[?#]/)[0] ?? '')?.[1];
  const id = part === undefined ? null : listingIdOf(part);
  if (id !== null) return `/listing/${id}`;
  if (!/\/\/(?:[^/?#]+\/)?(?:(?:so|en|ar)\/)?auth\/(?:email|verify)\/?(?:[?#]|$)/.test(url)) {
    return url;
  }
  const token = /[?#&]token=([\w-]{64})(?=&|#|$)/.exec(url)?.[1];
  return token ? `/email-link?token=${token}` : '/email-link';
}
