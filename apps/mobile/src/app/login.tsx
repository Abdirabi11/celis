import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslations } from 'use-intl';

import { Button } from '../components/button';
import { Screen } from '../components/screen';
import { goBack, goOn } from '../login/after-sign-in';
import { EmailSignIn } from '../login/email-sign-in';
import { PhoneSignIn } from '../login/phone-sign-in';

export default function Login() {
  const t = useTranslations();
  const { first } = useLocalSearchParams<{ first?: string }>();
  const [method, setMethod] = useState<'phone' | 'email'>('phone');
  const isPhone = method === 'phone';

  const alternatives = (
    <>
      <Button
        testID="other-method"
        variant="secondary"
        title={t(isPhone ? 'login.useEmail' : 'login.usePhone')}
        onPress={() => {
          setMethod(isPhone ? 'email' : 'phone');
        }}
      />
      {first ? (
        <Button testID="skip" variant="plain" title={t('mobile.skip')} onPress={goBack} />
      ) : null}
    </>
  );
  return (
    <Screen>
      {isPhone ? (
        <PhoneSignIn onDone={goOn} alternatives={alternatives} />
      ) : (
        <EmailSignIn alternatives={alternatives} />
      )}
    </Screen>
  );
}
