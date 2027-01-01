import { StyleSheet, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { digitsOnly, formatPhone, operatorHint } from '@celis/contracts/phone';
import { isolate } from '@celis/i18n/locales';

import { Button } from '../components/button';
import { Heading } from '../components/heading';
import { Input } from '../components/input';
import { Text } from '../components/text';
import { colors, radii, space } from '../theme';

import { Consent } from './consent';
import { formatNational } from './phone-format';
import { Resend } from './resend';
import { CODE_LENGTH } from './sms-code';
import { usePhoneSignIn } from './use-sign-in';

import type { ReactNode } from 'react';

interface PhoneSignInProps {
  onDone: (isNameless: boolean) => void;
  /** Other ways on, shown only at the start and not in the middle. */
  alternatives: ReactNode;
}

export function PhoneSignIn({ onDone, alternatives }: PhoneSignInProps) {
  const t = useTranslations('login');
  const tMobile = useTranslations('mobile');
  const flow = usePhoneSignIn(onDone);

  if (flow.step === 'consent') {
    return (
      <Consent
        isPending={flow.isVerifying}
        isOutdated={flow.isOutdated}
        error={flow.error}
        onAccept={flow.accept}
      />
    );
  }
  if (flow.step === 'code') {
    return (
      <>
        <Heading
          title={t('codeTitle')}
          text={t('codeSent', { phone: isolate(formatPhone(flow.sentTo ?? ''), 'ltr') })}
        />
        <Input
          testID="code"
          label={t('code')}
          hint={tMobile('fillCode')}
          error={flow.error}
          isLatin
          autoFocus
          value={flow.code}
          onChangeText={(text) => {
            flow.enterCode(digitsOnly(text).slice(0, CODE_LENGTH));
          }}
          keyboardType="number-pad"
          // Android and iOS each have a name for codes from an SMS.
          autoComplete="one-time-code"
          textContentType="oneTimeCode"
          importantForAutofill="yes"
          style={styles.code}
        />
        <Button
          testID="verify"
          title={t('continue')}
          isLoading={flow.isVerifying}
          disabled={flow.code.length < CODE_LENGTH}
          onPress={() => {
            flow.enterCode(flow.code);
          }}
        />
        <Resend
          title={t('resend')}
          nextAt={flow.nextAt}
          isLoading={flow.isSending}
          onPress={flow.sendCode}
        />
        <Button
          testID="change-phone"
          variant="plain"
          title={t('change')}
          onPress={flow.changePhone}
        />
      </>
    );
  }
  const operator = operatorHint(flow.phone);
  return (
    <>
      <Heading title={t('title')} text={tMobile('signInText')} />
      <View style={styles.field}>
        <Input
          testID="phone"
          label={t('phone')}
          hint={t('phoneHint')}
          error={flow.error}
          prefix="+252"
          isLatin
          value={flow.phone}
          onChangeText={(text) => {
            flow.setPhone(formatNational(text));
          }}
          keyboardType="phone-pad"
          autoComplete="tel"
          textContentType="telephoneNumber"
          returnKeyType="go"
          onSubmitEditing={flow.sendCode}
        />
        {operator ? (
          <View accessibilityLiveRegion="polite" style={styles.badge}>
            <Text size="sm" weight="medium" color="success">
              {t('operator', { operator })}
            </Text>
          </View>
        ) : null}
      </View>
      <Button
        testID="send-code"
        title={t('sendCode')}
        isLoading={flow.isSending}
        onPress={flow.sendCode}
      />
      {alternatives}
    </>
  );
}

const styles = StyleSheet.create({
  field: { gap: space(2) },
  badge: {
    alignSelf: 'flex-start',
    paddingHorizontal: space(3),
    paddingVertical: space(1),
    borderRadius: radii.full,
    backgroundColor: colors.successSoft,
  },
  code: { fontSize: 24, letterSpacing: 6 },
});
