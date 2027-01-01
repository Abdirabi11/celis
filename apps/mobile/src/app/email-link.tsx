import { router, useLocalSearchParams } from 'expo-router';
import { useTranslations } from 'use-intl';

import { Button } from '../components/button';
import { ErrorText, Heading } from '../components/heading';
import { Screen } from '../components/screen';
import { goOn } from '../login/after-sign-in';
import { Consent } from '../login/consent';
import { useProof } from '../login/use-sign-in';

/**
 * Opened by the link in the email. Waits for a tap: a link that someone else sent must not sign
 * people in to an account that is not theirs.
 */
export default function EmailLink() {
  const t = useTranslations('login');
  const { token } = useLocalSearchParams<{ token?: string }>();
  const proof = useProof(goOn);
  if (proof.needsConsent) {
    return (
      <Screen>
        <Consent
          isPending={proof.isPending}
          isOutdated={proof.isOutdated}
          error={proof.error}
          onAccept={proof.accept}
        />
      </Screen>
    );
  }
  return (
    <Screen>
      <Heading title={t('linkTitle')} text={t('linkText')} />
      <ErrorText>{proof.error}</ErrorText>
      <Button
        testID="continue"
        title={t('continue')}
        isLoading={proof.isPending}
        onPress={() => {
          if (token) proof.verify({ token });
          else proof.setError('MAGIC_LINK_INVALID');
        }}
      />
      {proof.error ? (
        <Button
          variant="secondary"
          title={t('newLink')}
          onPress={() => {
            router.replace('/login');
          }}
        />
      ) : null}
    </Screen>
  );
}
