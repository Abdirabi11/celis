import 'server-only';

import { cookies } from 'next/headers';

import { ADMIN_MESSAGES } from '@celis/i18n/admin';
import type { AdminLocale, AdminMessages } from '@celis/i18n/admin';

import { currentLocale } from './locale';

export const getLocale = async (): Promise<AdminLocale> => currentLocale(await cookies());
export const getMessages = async (): Promise<AdminMessages> => ADMIN_MESSAGES[await getLocale()];
