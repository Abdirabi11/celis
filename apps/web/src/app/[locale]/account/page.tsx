import {
  ChevronRightIcon,
  HeartIcon,
  LanguagesIcon,
  PackageIcon,
  SmartphoneIcon,
  Trash2Icon,
  UserRoundIcon,
} from 'lucide-react';
import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';

import { LogoutButton } from '@/components/account/logout-button';
import { FormMessages } from '@/components/form-messages';
import { Card, Narrow } from '@/components/ui';
import { getMe } from '@/server/user';

const PAGES = [
  { path: 'me/listings', section: 'mine', Icon: PackageIcon },
  { path: 'me/favorites', section: 'favorites', Icon: HeartIcon },
  { path: 'account/profile', section: 'profile', Icon: UserRoundIcon },
  { path: 'account/sessions', section: 'sessions', Icon: SmartphoneIcon },
  { path: 'account/language', section: 'language', Icon: LanguagesIcon },
  { path: 'account/delete', section: 'deletion', Icon: Trash2Icon },
] as const;

export default async function AccountPage() {
  const locale = await getLocale();
  const me = await getMe();
  const t = await getTranslations();
  return (
    <Narrow>
      <div>
        <h1 className="text-2xl font-bold">{t('account.title')}</h1>
        <p className="mt-1 text-lg">
          <bdi>{me.displayName ?? t('account.nameless')}</bdi>
        </p>
        <p className="text-sm text-ink-muted">
          {t('account.memberSince', { date: new Date(me.createdAt) })}
        </p>
      </div>
      {!me.consent.isCurrent && (
        <div className="rounded-md bg-warning-soft p-3 text-warning-soft-text">
          {t('account.consentOld')}{' '}
          <Link href={`/${locale}/terms`} className="underline underline-offset-4">
            {t('nav.terms')}
          </Link>
          {' · '}
          <Link href={`/${locale}/privacy`} className="underline underline-offset-4">
            {t('nav.privacy')}
          </Link>
        </div>
      )}
      <Card className="divide-y !p-0">
        {PAGES.map(({ path, section, Icon }) => (
          <Link
            key={path}
            href={`/${locale}/${path}`}
            className="flex min-h-14 items-center gap-3 px-4"
          >
            <Icon aria-hidden className="size-5 text-ink-muted" />
            {t(`${section}.title`)}
            <ChevronRightIcon
              aria-hidden
              className="ms-auto size-5 text-ink-muted rtl:-scale-x-100"
            />
          </Link>
        ))}
      </Card>
      <FormMessages sections={['account']}>
        <LogoutButton />
      </FormMessages>
    </Narrow>
  );
}
