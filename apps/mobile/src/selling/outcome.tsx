import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { useTranslations } from 'use-intl';

import type { ModerationReasonCode } from '@celis/contracts';
import { REVIEW_SLA } from '@celis/contracts/review-sla';
import { isolate } from '@celis/i18n/locales';
import { moderationReasonText } from '@celis/i18n/moderation';
import type { Outcome } from '@celis/selling/machine';
import { isReviewOpen } from '@celis/selling/review-hours';

import { Button } from '../components/button';
import { Icon } from '../components/icon';
import { Text } from '../components/text';
import { useLocaleSwitch } from '../i18n/provider';
import { space } from '../theme';

const LOOK = {
  active: { icon: 'done', color: 'success' },
  pending_review: { icon: 'clock', color: 'primary' },
  rejected: { icon: 'refused', color: 'danger' },
} as const;

const time = (hour: number) => isolate(`${String(hour).padStart(2, '0')}:00`, 'ltr');

function useTexts({ status, rejectionReason }: Outcome): { heading: string; text: string } {
  const t = useTranslations('sell');
  const { locale } = useLocaleSwitch();
  const { opensAtHour, closesAtHour, targetSec } = REVIEW_SLA;
  switch (status) {
    case 'active':
      return { heading: t('liveTitle'), text: t('liveText') };
    case 'pending_review':
      return {
        heading: t('reviewTitle'),
        text: isReviewOpen(REVIEW_SLA)
          ? t('reviewSoon', { minutes: targetSec / 60 })
          : t('reviewMorning', { from: time(opensAtHour), to: time(closesAtHour) }),
      };
    case 'rejected':
      return {
        heading: t('rejectedTitle'),
        text: moderationReasonText((rejectionReason ?? 'other') as ModerationReasonCode, locale),
      };
  }
}

/** What became of it: online, being reviewed, or refused. */
export function OutcomeScreen({ outcome, onAnother }: { outcome: Outcome; onAnother: () => void }) {
  const t = useTranslations('sell');
  const { heading, text } = useTexts(outcome);
  const { id, title, status } = outcome;
  const { icon, color } = LOOK[status];
  return (
    <View testID={`outcome-${status}`} style={styles.outcome}>
      <Icon name={icon} size={56} color={color} />
      <Text size="xl" weight="bold" accessibilityRole="header" style={styles.centered}>
        {heading}
      </Text>
      <Text accessibilityLiveRegion="polite" style={styles.centered}>
        {text}
      </Text>
      <Text weight="medium" style={styles.centered}>
        {title}
      </Text>
      <View style={styles.buttons}>
        {status === 'rejected' ? (
          <Button
            testID="edit-refused"
            title={t('rejectedEdit')}
            onPress={() => {
              router.push(`/sell/${id}`);
            }}
          />
        ) : (
          <Button
            testID="see-listing"
            title={t('seeListing')}
            onPress={() => {
              router.push(`/listing/${id}`);
            }}
          />
        )}
        <Button
          testID="my-listings"
          variant="secondary"
          title={t('myListings')}
          onPress={() => {
            router.push('/my-listings');
          }}
        />
        <Button testID="another" variant="plain" title={t('another')} onPress={onAnother} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  outcome: { alignItems: 'center', gap: space(3), paddingVertical: space(6) },
  centered: { textAlign: 'center' },
  buttons: { alignSelf: 'stretch', gap: space(2), marginTop: space(3) },
});
