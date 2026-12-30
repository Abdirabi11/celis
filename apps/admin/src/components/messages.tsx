'use client';

import { createContext, use } from 'react';

import { ADMIN_MESSAGES } from '@celis/i18n/admin';
import type { AdminLocale, AdminMessages } from '@celis/i18n/admin';

import { PostError } from '@/lib/post';

import type { ReactNode } from 'react';

const LocaleContext = createContext<AdminLocale>('en');

export function LocaleProvider({ locale, children }: { locale: AdminLocale; children: ReactNode }) {
  return <LocaleContext value={locale}>{children}</LocaleContext>;
}

export const useLocale = (): AdminLocale => use(LocaleContext);
export const useMessages = (): AdminMessages => ADMIN_MESSAGES[useLocale()];

/** What went wrong, for a form or a toast. */
export function errorText(messages: AdminMessages, error: unknown): string {
  const codes: Record<string, string> = messages.codes;
  return (error instanceof PostError && codes[error.code]) || messages.codes.fallback;
}
