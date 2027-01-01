'use client';

import { createContext, use } from 'react';

import type { AppMessages } from '@celis/i18n/app';

/**
 * Sections whose texts are ready as they are: without values, plurals or dates. Reading them needs
 * no next-intl in the browser, whose message parser weighs 13 KB. A test keeps them that way.
 */
export const PLAIN_SECTIONS = ['actions', 'codes'] as const satisfies (keyof AppMessages)[];
export type PlainTexts = Partial<Pick<AppMessages, (typeof PLAIN_SECTIONS)[number]>>;

const TextsContext = createContext<PlainTexts>({});
export const TextsProvider = TextsContext.Provider;

/** The texts of one section, for client components: `useTexts('actions').share`. */
export function useTexts<Section extends keyof PlainTexts>(
  section: Section,
): NonNullable<PlainTexts[Section]> {
  const texts = use(TextsContext)[section];
  if (!texts) throw new Error(`No texts of "${section}": wrap this in <PlainMessages>`);
  return texts;
}
