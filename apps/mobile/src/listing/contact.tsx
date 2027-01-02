import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { ApiError } from '@celis/api-client';
import type { ResponseOf, Schemas } from '@celis/api-client';
import { formatPhone } from '@celis/contracts/phone';
import { safetyTips } from '@celis/i18n/contact';
import { isolate } from '@celis/i18n/locales';

import { Button } from '../components/button';
import { ErrorText } from '../components/heading';
import { Sheet } from '../components/sheet';
import { Text } from '../components/text';
import { useLocaleSwitch } from '../i18n/provider';
import { api } from '../lib/api';
import { useSessionStatus } from '../lib/session';
import { useSubmit } from '../lib/use-submit';
import { space } from '../theme';

type Channel = 'call' | 'whatsapp';
type Revealed = ResponseOf<'POST /v1/listings/{id}/contact'>;

const HOUR_SEC = 3600;
/** The tips come before the first number, once each time the app is opened (blueprint §4.5). */
let haveSeenTips = false;
export const forgetTips = () => {
  haveSeenTips = false;
};

/** "Call" and "WhatsApp". The number is only asked for after a tap, and the API counts it. */
export function Contact({ listing }: { listing: Schemas['ListingDetail'] }) {
  const t = useTranslations();
  const { locale } = useLocaleSwitch();
  const isSignedIn = useSessionStatus() === 'signedIn';
  const { submit, isPending, error } = useSubmit();
  const [phone, setPhone] = useState<string | null>(null);
  /** What to go on with after the tips. */
  const [waiting, setWaiting] = useState<Channel | null>(null);

  const reveal = (channel: Channel) => {
    submit(async () => {
      const contact = await request(listing.id, channel, locale);
      if (channel === 'call') {
        // Stays on the screen: not every phone with this app can call, e.g. a tablet.
        setPhone(contact.phone);
        await dial(contact.phone);
      } else if (contact.whatsappUrl) {
        await Linking.openURL(contact.whatsappUrl);
      }
    });
  };
  const start = (channel: Channel) => {
    if (!isSignedIn) router.push('/login');
    else if (channel === 'call' && phone !== null) void dial(phone);
    else if (haveSeenTips) reveal(channel);
    else setWaiting(channel);
  };
  const channels = (['call', 'whatsapp'] as const).filter(
    (channel) => listing.contactPrefs[channel],
  );
  return (
    <View style={styles.contact}>
      <ErrorText>{error}</ErrorText>
      <View style={styles.buttons}>
        {channels.map((channel) => {
          const number = channel === 'call' && phone !== null ? formatPhone(phone) : null;
          return (
            <View key={channel} style={styles.button}>
              <Button
                testID={number === null ? channel : 'phone-number'}
                icon={channel === 'call' ? 'phone' : 'whatsapp'}
                variant={channel === 'call' ? 'primary' : 'secondary'}
                title={
                  number === null
                    ? t(channel === 'call' ? 'mobile.call' : 'actions.whatsapp')
                    : isolate(number, 'ltr')
                }
                disabled={isPending}
                onPress={() => {
                  start(channel);
                }}
              />
            </View>
          );
        })}
      </View>
      {waiting && (
        <Sheet
          title={t('actions.tipsTitle')}
          onClose={() => {
            setWaiting(null);
          }}
          footer={
            <Button
              testID="accept-tips"
              title={t('actions.tipsAccept')}
              onPress={() => {
                haveSeenTips = true;
                setWaiting(null);
                reveal(waiting);
              }}
            />
          }
        >
          <SafetyTips />
        </Sheet>
      )}
    </View>
  );
}

export function SafetyTips() {
  const { locale } = useLocaleSwitch();
  return (
    <View style={styles.tips}>
      {safetyTips(locale).map(({ id, text }) => (
        <View key={id} style={styles.tip}>
          <Text accessible={false}>•</Text>
          <Text style={styles.button}>{text}</Text>
        </View>
      ))}
    </View>
  );
}

/** The number is on the screen in any case. */
const dial = (phone: string) => Linking.openURL(`tel:${phone}`).catch(() => undefined);

async function request(
  id: string,
  channel: Channel,
  locale: 'so' | 'en' | 'ar',
): Promise<Revealed> {
  try {
    return await api.request('POST /v1/listings/{id}/contact', {
      path: { id },
      body: { channel, locale },
    });
  } catch (error) {
    // Not "wait a little": the numbers of a whole day are used up.
    if (error instanceof ApiError && (error.retryAfterSec ?? 0) > HOUR_SEC) {
      const { status, message, details, requestId, retryAfterSec } = error;
      throw new ApiError(status, 'CONTACT_LIMIT', message, details, requestId, retryAfterSec);
    }
    throw error;
  }
}

const styles = StyleSheet.create({
  contact: { gap: space(2) },
  buttons: { flexDirection: 'row', gap: space(2) },
  button: { flex: 1 },
  tips: { gap: space(2) },
  tip: { flexDirection: 'row', gap: space(2) },
});
