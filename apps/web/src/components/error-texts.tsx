'use client';

import { createContext, use } from 'react';

import type { AppMessages } from '@celis/i18n/app';

export type ErrorTexts = Pick<AppMessages['errors'], 'title' | 'text'> & { retry: string };

/** The error page runs in the browser, and gets only these three texts instead of all of them. */
const ErrorTextsContext = createContext<ErrorTexts | null>(null);
export const ErrorTextsProvider = ErrorTextsContext.Provider;
export const useErrorTexts = () => use(ErrorTextsContext);
