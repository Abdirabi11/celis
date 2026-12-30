import createNextIntlPlugin from 'next-intl/plugin';

import type { NextConfig } from 'next';

const isDevelopment = process.env.NODE_ENV === 'development';

/**
 * One policy for all pages. Public pages are rendered ahead and cached, so they cannot have a new
 * nonce per visit: inline scripts are allowed, scripts and requests to other sites are not (ADR-0017).
 */
const CONTENT_SECURITY_POLICY = Object.entries({
  'default-src': "'none'",
  // React uses eval in development for better error messages.
  'script-src': `'self' 'unsafe-inline'${isDevelopment ? " 'unsafe-eval'" : ''}`,
  'style-src': "'self' 'unsafe-inline'",
  'img-src': "'self' data:",
  'font-src': "'self'",
  'connect-src': "'self'",
  'manifest-src': "'self'",
  'form-action': "'self'",
  'base-uri': "'none'",
  'frame-ancestors': "'none'",
  'object-src': "'none'",
})
  .map(([directive, value]) => `${directive} ${value}`)
  .join('; ');

const SECURITY_HEADERS = {
  'Content-Security-Policy': CONTENT_SECURITY_POLICY,
  'Strict-Transport-Security': 'max-age=63072000; includeSubDomains',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), geolocation=(), microphone=(), payment=(), usb=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
};

const config: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  // `next dev` would write an AGENTS.md into the repository.
  agentRules: false,
  // Listing photos come ready-made from the CDN.
  images: { unoptimized: true },
  headers: () =>
    Promise.resolve([
      {
        source: '/:path*',
        headers: Object.entries(SECURITY_HEADERS).map(([key, value]) => ({ key, value })),
      },
    ]),
};

export default createNextIntlPlugin('./src/i18n/request.ts')(config);
