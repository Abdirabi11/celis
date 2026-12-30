import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = { robots: { index: false } };

/** src/proxy.ts keeps visitors out of here; each page asks the API as the signed-in user. */
export default function AccountLayout({ children }: { children: ReactNode }) {
  return children;
}
