import { useTranslations } from 'use-intl';

import { isolate } from '@celis/i18n/locales';

import { Button } from '../components/button';
import { ErrorText, Heading } from '../components/heading';
import { Input } from '../components/input';

import { Resend } from './resend';
import { useEmailSignIn } from './use-sign-in';

import type { ReactNode } from 'react';

/** Sends a link. Tapping it in the email opens the app again, at `email-link`. */
export function EmailSignIn({ alternatives }: { alternatives: ReactNode }) {
  const t = useTranslations('login');
  const flow = useEmailSignIn();
  if (flow.sentTo) {
    return (
      <>
        <Heading
          title={t('linkSentTitle')}
          text={t('linkSentText', { email: isolate(flow.sentTo, 'ltr') })}
        />
        <ErrorText>{flow.error}</ErrorText>
        <Resend
          title={t('resendLink')}
          nextAt={flow.nextAt}
          isLoading={flow.isPending}
          onPress={flow.sendLink}
        />
        <Button variant="plain" title={t('changeEmail')} onPress={flow.changeEmail} />
      </>
    );
  }
  return (
    <>
      <Heading title={t('title')} />
      <Input
        testID="email"
        label={t('email')}
        hint={t('emailHint')}
        error={flow.error}
        isLatin
        value={flow.email}
        onChangeText={flow.setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="emailAddress"
        maxLength={254}
        returnKeyType="go"
        onSubmitEditing={flow.sendLink}
      />
      <Button
        testID="send-link"
        title={t('sendLink')}
        isLoading={flow.isPending}
        onPress={flow.sendLink}
      />
      {alternatives}
    </>
  );
}
