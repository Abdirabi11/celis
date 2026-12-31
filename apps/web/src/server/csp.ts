const isDevelopment = process.env.NODE_ENV === 'development';

/**
 * One policy for all pages. Public pages are rendered ahead and cached, so they cannot have a new
 * nonce per visit: inline scripts are allowed, scripts and requests to other sites are not (ADR-0017).
 * Sent by the proxy, not next.config.ts: a build does not know where the photos will come from.
 */
export const contentSecurityPolicy = ({
  mediaOrigin,
  uploadOrigin,
}: {
  mediaOrigin: string;
  uploadOrigin: string;
}) =>
  Object.entries({
    'default-src': "'none'",
    // React uses eval in development for better error messages.
    'script-src': `'self' 'unsafe-inline'${isDevelopment ? " 'unsafe-eval'" : ''}`,
    'style-src': "'self' 'unsafe-inline'",
    // blob: photos that somebody has chosen and not sent yet.
    'img-src': `'self' data: blob: ${mediaOrigin}`,
    'font-src': "'self'",
    'connect-src': `'self' ${uploadOrigin}`,
    // Makes photos smaller.
    'worker-src': "'self'",
    'manifest-src': "'self'",
    'form-action': "'self'",
    'base-uri': "'none'",
    'frame-ancestors': "'none'",
    'object-src': "'none'",
  })
    .map(([directive, value]) => `${directive} ${value}`)
    .join('; ');
