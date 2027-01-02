import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslations } from 'use-intl';

import { Button } from '../components/button';
import { Checkbox } from '../components/checkbox';
import { ErrorText, Heading } from '../components/heading';
import { Screen } from '../components/screen';
import { Text } from '../components/text';
import { deleteAccount } from '../lib/account';
import { useSubmit } from '../lib/use-submit';
import { goBack } from '../login/after-sign-in';
import { meQuery } from '../queries';
import { forgetDrafts } from '../selling/drafts';

export default function DeleteAccount() {
  const t = useTranslations('deletion');
  const tCommon = useTranslations('common');
  const { data: me } = useQuery(meQuery());
  const { submit, isPending, error } = useSubmit();
  const [isConfirmed, setIsConfirmed] = useState(false);
  const [isMissing, setIsMissing] = useState(false);
  const [isDone, setIsDone] = useState(false);
  if (isDone) {
    return (
      <Screen>
        <Heading title={t('doneTitle')} text={t('doneText')} />
        <Button title={tCommon('home')} onPress={goBack} />
      </Screen>
    );
  }
  return (
    <Screen>
      <Heading title={t('title')} text={t('text')} />
      <Text>{t('lost')}</Text>
      <Checkbox
        testID="confirm"
        label={t('confirm')}
        isChecked={isConfirmed}
        onChange={setIsConfirmed}
      >
        {t('confirm')}
      </Checkbox>
      <ErrorText>{isMissing && !isConfirmed ? t('confirmNeeded') : error}</ErrorText>
      <Button
        testID="delete"
        variant="danger"
        title={t('action')}
        isLoading={isPending}
        onPress={() => {
          setIsMissing(!isConfirmed);
          if (!isConfirmed) return;
          submit(async () => {
            await deleteAccount();
            if (me) forgetDrafts(me.id);
            setIsDone(true);
          });
        }}
      />
    </Screen>
  );
}
