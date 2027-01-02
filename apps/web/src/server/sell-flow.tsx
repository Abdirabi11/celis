import 'server-only';

import { BanIcon, SmartphoneIcon } from 'lucide-react';
import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';

import { MODERATION_REASON_CODES, REVIEW_SLA } from '@celis/contracts';
import { moderationReasonText } from '@celis/i18n';
import { toSellData } from '@celis/selling/catalog';
import type { StartWith } from '@celis/selling/start';

import { FormMessages } from '@/components/form-messages';
import { SellFlow } from '@/components/selling/sell-flow';
import { buttonClass, EmptyState, Narrow } from '@/components/ui';

import { getCatalog } from './catalog';
import { getMe } from './user';

/** The posting flow for the signed-in user, or why they cannot sell. */
export async function SellPage({ listing }: { listing?: Exclude<StartWith, { kind: 'new' }> }) {
  const locale = await getLocale();
  const [me, { categories, cities }, t] = await Promise.all([
    getMe(),
    getCatalog(locale),
    getTranslations('sell'),
  ]);
  // Said now, not after seven steps.
  if (me.status !== 'active') {
    return (
      <EmptyState icon={<BanIcon />} title={t('restrictedTitle')} text={t('restrictedText')} />
    );
  }
  if (!me.identities.some(({ type, verifiedAt }) => type === 'phone' && verifiedAt !== null)) {
    return (
      <EmptyState icon={<SmartphoneIcon />} title={t('phoneTitle')} text={t('phoneText')}>
        <Link href={`/${locale}/account`} className={buttonClass()}>
          {t('signInWithPhone')}
        </Link>
      </EmptyState>
    );
  }
  const data = toSellData(categories, cities);
  const home = data.cities.find(({ id }) => id === me.defaultCity?.id);
  return (
    <Narrow>
      <FormMessages sections={['sell', 'conditions', 'browse']}>
        <SellFlow
          userId={me.id}
          categories={data.categories}
          cities={data.cities}
          startWith={
            listing ?? {
              kind: 'new',
              // Most people need not choose: there is one city at launch.
              cityId: (home ?? (data.cities.length === 1 ? data.cities[0] : undefined))?.id ?? '',
            }
          }
          reasons={Object.fromEntries(
            MODERATION_REASON_CODES.map((code) => [code, moderationReasonText(code, locale)]),
          )}
          hours={REVIEW_SLA}
        />
      </FormMessages>
    </Narrow>
  );
}
