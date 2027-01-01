import createNextIntlPlugin from 'next-intl/plugin';

import type { NextConfig } from 'next';

/** The content security policy comes from the proxy (src/server/csp.ts). */
const SECURITY_HEADERS = {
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
  // The tags for link previews are in the head for everybody, not only for the apps that Next.js
  // knows: nothing is slower, since pages wait for the same data.
  htmlLimitedBots: /.*/,
  // Listing photos come ready-made from the CDN.
  images: { unoptimized: true },
  // How long a CDN may show an old page while it gets a new one: its scripts must still be there.
  expireTime: 24 * 3600,
  headers: () =>
    Promise.resolve([
      {
        source: '/:path*',
        headers: Object.entries(SECURITY_HEADERS).map(([key, value]) => ({ key, value })),
      },
      {
        // Their names stay the same when they change.
        source: '/:file(icons/.*|icon.svg)',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=604800' }],
      },
    ]),
};

export default createNextIntlPlugin('./src/i18n/request.ts')(config);
