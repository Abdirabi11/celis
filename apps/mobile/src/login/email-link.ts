/**
 * Links that open the app, as a path of ours. The sign-in email has
 * `https://<website>/auth/email#token=…`, the app's own form is `celis://auth/verify#token=…`.
 */
export function toAppPath(url: string): string {
  if (!/\/\/(?:[^/?#]+\/)?(?:(?:so|en|ar)\/)?auth\/(?:email|verify)\/?(?:[?#]|$)/.test(url)) {
    return url;
  }
  const token = /[?#&]token=([\w-]{64})(?=&|#|$)/.exec(url)?.[1];
  return token ? `/email-link?token=${token}` : '/email-link';
}
