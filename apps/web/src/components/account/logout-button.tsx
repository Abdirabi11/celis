'use client';

import { useLocale, useTranslations } from 'next-intl';

import { Button, FormError } from '@/components/ui';
import { goTo, postJson } from '@/lib/post';
import { useSubmit } from '@/lib/use-submit';

export function LogoutButton() {
  const t = useTranslations('account');
  const locale = useLocale();
  const { submit, isPending, error } = useSubmit();
  return (
    <div>
      <Button
        variant="outline"
        className="w-full"
        disabled={isPending}
        onClick={() => {
          submit(async () => {
            await postJson('/api/auth/logout');
            goTo(`/${locale}`);
          });
        }}
      >
        {t('logout')}
      </Button>
      <FormError text={error} />
    </div>
  );
}
