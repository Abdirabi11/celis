import { NextIntlClientProvider } from 'next-intl';
import { getMessages } from 'next-intl/server';

import type { AppMessages } from '@celis/i18n/app';

import type { ReactNode } from 'react';

/** The texts that forms need in the browser. Pages without forms send none. */
export async function FormMessages({
  sections,
  children,
}: {
  sections: (keyof AppMessages)[];
  children: ReactNode;
}) {
  const messages = await getMessages();
  const wanted = Object.fromEntries(
    (['common', 'codes', ...sections] as const).map((section) => [section, messages[section]]),
  );
  return <NextIntlClientProvider messages={wanted}>{children}</NextIntlClientProvider>;
}
