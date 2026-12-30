import { CirclePlusIcon, HouseIcon, SearchIcon, UserRoundIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';

import { NavLink } from './nav-link';

/** Within reach of the thumb, on small screens only. */
export function BottomNav() {
  const t = useTranslations('nav');
  const locale = useLocale();
  return (
    <nav
      aria-label={t('main')}
      className="fixed inset-x-0 bottom-0 z-10 flex border-t bg-surface pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <NavLink href={`/${locale}`} isExact>
        <HouseIcon aria-hidden />
        {t('home')}
      </NavLink>
      <NavLink href={`/${locale}/search`}>
        <SearchIcon aria-hidden />
        {t('search')}
      </NavLink>
      <NavLink href={`/${locale}/post`}>
        <CirclePlusIcon aria-hidden />
        {t('post')}
      </NavLink>
      <NavLink href={`/${locale}/account`}>
        <UserRoundIcon aria-hidden />
        {t('account')}
      </NavLink>
    </nav>
  );
}
