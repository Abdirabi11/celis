import { StyleSheet, View } from 'react-native';
import { useTranslations } from 'use-intl';

import type { Schemas } from '@celis/api-client';

import { Avatar } from '../components/avatar';
import { Card } from '../components/card';
import { Icon } from '../components/icon';
import { Text } from '../components/text';
import { useLowData } from '../lib/low-data';
import { colors, radii, space } from '../theme';

/** Name, picture and signs of trust (blueprint §4.5). */
export function SellerCard({ seller }: { seller: Schemas['ListingDetail']['seller'] }) {
  const t = useTranslations();
  const [isLowData] = useLowData();
  const name = seller.displayName ?? t('seller.nameless');
  return (
    <Card>
      <View style={styles.person}>
        <Avatar name={name} url={isLowData ? null : seller.avatarUrl} />
        <View style={styles.texts}>
          <Text size="lg" weight="semibold">
            {name}
          </Text>
          <Text size="sm" color="inkMuted">
            {t('mobile.memberSince', { year: seller.memberSince.slice(0, 4) })}
          </Text>
          <Text size="sm" color="inkMuted">
            {t('seller.online', { count: seller.activeListings })}
          </Text>
        </View>
      </View>
      {seller.badges.length > 0 && (
        <View style={styles.badges}>
          {seller.badges.map((badge) => (
            <View key={badge} style={styles.badge}>
              <Icon name="check" size={16} color="success" />
              <Text size="sm" weight="medium" color="success">
                {t(`seller.${badge}`)}
              </Text>
            </View>
          ))}
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  person: { flexDirection: 'row', alignItems: 'center', gap: space(3) },
  texts: { flex: 1 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(1),
    paddingHorizontal: space(3),
    paddingVertical: space(1),
    borderRadius: radii.full,
    backgroundColor: colors.successSoft,
  },
});
