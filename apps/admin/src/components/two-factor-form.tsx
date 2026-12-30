'use client';

import { CodeInput } from '@/components/code-input';
import { FormError } from '@/components/form-error';
import { useMessages } from '@/components/messages';
import { SubmitButton } from '@/components/submit-button';
import { Button } from '@/components/ui/button';
import { loadPage } from '@/lib/navigate';
import { postJson } from '@/lib/post';
import { useSubmit } from '@/lib/use-submit';

export function TwoFactorForm({ next }: { next: string }) {
  const { signIn, twoFactor } = useMessages();
  const { submit, error, isPending } = useSubmit();
  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        const code = new FormData(event.currentTarget).get('code');
        submit(async () => {
          await postJson('/api/auth/two-factor', { code });
          loadPage(next);
        });
      }}
    >
      <CodeInput id="totp" label={signIn.codeLabel} autoFocus />
      <FormError text={error} />
      <SubmitButton isPending={isPending}>{twoFactor.verify}</SubmitButton>
      <Button
        type="button"
        variant="link"
        size="inline"
        onClick={() => {
          submit(async () => {
            await postJson('/api/auth/logout');
            loadPage('/login');
          });
        }}
      >
        {signIn.otherWay}
      </Button>
    </form>
  );
}
