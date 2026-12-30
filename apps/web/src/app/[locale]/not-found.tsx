import { MapPinOffIcon } from 'lucide-react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';

import { buttonClass, EmptyState } from '@/components/ui';

export default function NotFound() {
  const t = useTranslations();
  return (
    <EmptyState
      icon={<MapPinOffIcon />}
      title={t('errors.notFoundTitle')}
      text={t('errors.notFoundText')}
    >
      <Link href={`/${useLocale()}`} className={buttonClass()}>
        {t('common.home')}
      </Link>
    </EmptyState>
  );
}
