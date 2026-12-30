/** A policy with a new nonce. Next.js puts the nonce on its own scripts; no others run. */
export function contentSecurityPolicy(
  mediaOrigin: string,
  nonce = Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64'),
  isDevelopment = process.env.NODE_ENV === 'development',
): string {
  return Object.entries({
    'default-src': "'none'",
    // React uses eval in development for better error messages.
    'script-src': `'self' 'nonce-${nonce}' 'strict-dynamic'${isDevelopment ? " 'unsafe-eval'" : ''}`,
    // Menus and toasts set inline styles, and sonner adds a <style> element without a nonce.
    'style-src': "'self' 'unsafe-inline'",
    'img-src': `'self' data: ${mediaOrigin}`,
    'font-src': "'self'",
    'connect-src': "'self'",
    'form-action': "'self'",
    'base-uri': "'none'",
    'frame-ancestors': "'none'",
    'object-src': "'none'",
  })
    .map(([directive, value]) => `${directive} ${value}`)
    .join('; ');
}
