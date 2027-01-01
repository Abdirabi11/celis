import { useTranslations } from 'use-intl';

import { checkBlocked, signOut } from '../lib/account';
import { useSubmit } from '../lib/use-submit';

import { Button } from './button';
import { ErrorText, Heading } from './heading';
import { Screen } from './screen';

/** In place of the whole app while the API refuses the account. */
export function Blocked({ status }: { status: 'suspended' | 'banned' }) {
  const t = useTranslations();
  const { submit, isPending, error } = useSubmit();
  const title = t(status === 'banned' ? 'codes.ACCOUNT_BANNED' : 'codes.ACCOUNT_SUSPENDED');
  return (
    <Screen>
      <Heading title={title} text={t('mobile.blockedText')} />
      {/* "Suspended" once more is the title, not an error. */}
      <ErrorText>{error === title ? undefined : error}</ErrorText>
      <Button
        testID="check-again"
        title={t('mobile.checkAgain')}
        isLoading={isPending}
        onPress={() => {
          submit(checkBlocked);
        }}
      />
      <Button
        testID="sign-out"
        variant="secondary"
        title={t('account.logout')}
        onPress={() => {
          void signOut();
        }}
      />
    </Screen>
  );
}
