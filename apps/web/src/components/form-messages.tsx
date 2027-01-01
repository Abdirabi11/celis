import { NextIntlClientProvider } from 'next-intl';
import { getMessages } from 'next-intl/server';

import type { AppMessages } from '@celis/i18n/app';

import { TextsProvider } from './texts';

import type { ReactNode } from 'react';

/** The texts that forms need in the browser, and next-intl to fill them in. Pages without forms send
 * none; those with a few buttons use <PlainMessages>. */
export async function FormMessages({
  sections,
  children,
}: {
  sections: (keyof AppMessages)[];
  children: ReactNode;
}) {
  const messages = await getMessages();
  const wanted = Object.fromEntries(
    (['common', ...sections] as const).map((section) => [section, messages[section]]),
  );
  return (
    <NextIntlClientProvider messages={wanted}>
      <TextsProvider value={{ codes: messages.codes }}>{children}</TextsProvider>
    </NextIntlClientProvider>
  );
}
