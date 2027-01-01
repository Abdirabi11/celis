import { PlusIcon, SearchIcon, UserRoundIcon } from 'lucide-react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';

import { Logo } from './logo';
import { buttonClass, inputClass } from './ui';

/** The same for everybody, signed in or not: "Account" leads to the sign-in page when needed. */
export function Header() {
  const t = useTranslations('nav');
  const locale = useLocale();
  return (
    <header className="border-b bg-surface">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
        <Link
          href={`/${locale}`}
          prefetch={false}
          aria-label={`Celis, ${t('home')}`}
          className="rounded-md py-1.5"
        >
          <Logo />
        </Link>
        {/* A plain form: works before any script has loaded. */}
        <form
          role="search"
          action={`/${locale}/search`}
          className="relative order-last w-full md:order-none md:w-auto md:flex-1"
        >
          <input
            type="search"
            name="q"
            maxLength={100}
            aria-label={t('searchLabel')}
            placeholder={t('searchPlaceholder')}
            className={`${inputClass} pe-12`}
          />
          <button
            type="submit"
            aria-label={t('search')}
            className="absolute inset-y-0 end-0 flex w-12 items-center justify-center text-primary"
          >
            <SearchIcon aria-hidden className="size-5" />
          </button>
        </form>
        <div className="ms-auto hidden items-center gap-2 md:flex">
          <Link href={`/${locale}/account`} prefetch={false} className={buttonClass('outline')}>
            <UserRoundIcon aria-hidden className="size-5" />
            {t('account')}
          </Link>
          <Link href={`/${locale}/post`} prefetch={false} className={buttonClass()}>
            <PlusIcon aria-hidden className="size-5" />
            {t('post')}
          </Link>
        </div>
      </div>
    </header>
  );
}
