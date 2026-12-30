'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';

import { Button, FormError } from '@/components/ui';
import { postJson } from '@/lib/post';
import { useSubmit } from '@/lib/use-submit';

export function SignOutDeviceButton({ id, label }: { id: string; label: string }) {
  const t = useTranslations('sessions');
  const router = useRouter();
  const { submit, isPending, error } = useSubmit();
  return (
    <div>
      <Button
        variant="outline"
        aria-label={label}
        disabled={isPending}
        onClick={() => {
          submit(async () => {
            await postJson(`/api/account/sessions/${id}/delete`);
            router.refresh();
          });
        }}
      >
        {t('signOut')}
      </Button>
      <FormError text={error} />
    </div>
  );
}
