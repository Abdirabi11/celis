import { useTranslations } from 'use-intl';

const MONTHS = ['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7', 'm8', 'm9', 'm10', 'm11', 'm12'] as const;
const MOGADISHU_MS = 3 * 60 * 60 * 1000;

/** "March 3" in the language of the app. By hand: Hermes knows no Somali months. */
export function useDay() {
  const t = useTranslations('mobile');
  return (date: Date): string => {
    // Somalia is UTC+3 all year.
    const local = new Date(date.getTime() + MOGADISHU_MS);
    return t('day', {
      day: String(local.getUTCDate()),
      month: t(`months.${MONTHS[local.getUTCMonth()] ?? 'm1'}`),
    });
  };
}
