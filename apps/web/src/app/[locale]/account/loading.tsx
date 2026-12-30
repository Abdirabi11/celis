import { useTranslations } from 'next-intl';

import { Narrow, Skeleton } from '@/components/ui';

/** As tall as the account page, so that nothing below it moves. */
export default function AccountLoading() {
  const t = useTranslations('common');
  return (
    <Narrow>
      <p role="status" className="sr-only">
        {t('loading')}
      </p>
      <Skeleton className="h-22 w-2/3" />
      <Skeleton className="h-56" />
      <Skeleton className="h-11" />
    </Narrow>
  );
}
