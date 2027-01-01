import { getMessages } from 'next-intl/server';

import { TextsProvider } from './texts';

import type { ReactNode } from 'react';

/** For pages whose client components only need fixed texts: see texts.tsx. */
export async function PlainMessages({ children }: { children: ReactNode }) {
  const { actions, codes } = await getMessages();
  return <TextsProvider value={{ actions, codes }}>{children}</TextsProvider>;
}
