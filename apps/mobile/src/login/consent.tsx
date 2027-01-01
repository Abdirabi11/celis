import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslations } from 'use-intl';

import { LEGAL_VERSIONS } from '@celis/contracts/legal-versions';
import { isolate } from '@celis/i18n/locales';

import { Button } from '../components/button';
import { Checkbox } from '../components/checkbox';
import { ErrorText, Heading } from '../components/heading';
import { Text } from '../components/text';

const DOCUMENTS = [
  { name: 'terms', version: LEGAL_VERSIONS.termsVersion },
  { name: 'privacy', version: LEGAL_VERSIONS.privacyVersion },
] as const;

interface ConsentProps {
  isPending: boolean;
  /** The API asks for newer documents than this app has. */
  isOutdated: boolean;
  error: string | undefined;
  onAccept: () => void;
}

/** Before an account is created (Data Protection Act 2023): both boxes, neither ticked ahead. */
export function Consent({ isPending, isOutdated, error, onAccept }: ConsentProps) {
  const t = useTranslations('consent');
  const tMobile = useTranslations('mobile');
  const [accepted, setAccepted] = useState({ terms: false, privacy: false });
  const [isMissing, setIsMissing] = useState(false);
  const isComplete = accepted.terms && accepted.privacy;
  const problem = isOutdated ? tMobile('updateNeeded') : error;
  return (
    <>
      <Heading title={t('title')} text={t('text')} />
      {DOCUMENTS.map(({ name, version }) => (
        <Checkbox
          key={name}
          testID={`accept-${name}`}
          label={t.markup(name, { version, link: (text) => text })}
          isChecked={accepted[name]}
          onChange={(isChecked) => {
            setAccepted({ ...accepted, [name]: isChecked });
          }}
        >
          {t.rich(name, {
            version: isolate(version, 'ltr'),
            // Opens over this screen, which keeps the code.
            link: (text) => (
              <Text
                key="link"
                weight="medium"
                color="primary"
                accessibilityRole="link"
                style={{ textDecorationLine: 'underline' }}
                onPress={() => {
                  router.push(`/legal/${name}`);
                }}
              >
                {text}
              </Text>
            ),
          })}
        </Checkbox>
      ))}
      <ErrorText>{isMissing && !isComplete ? t('needed') : problem}</ErrorText>
      <Button
        testID="accept"
        title={t('accept')}
        isLoading={isPending}
        onPress={() => {
          setIsMissing(!isComplete);
          if (isComplete) onAccept();
        }}
      />
    </>
  );
}
