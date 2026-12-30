'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';

import { FormError } from '@/components/form-error';
import { useMessages } from '@/components/messages';
import { SubmitButton } from '@/components/submit-button';
import { Button } from '@/components/ui/button';
import { postJson } from '@/lib/post';
import { useSubmit } from '@/lib/use-submit';

/**
 * Redeems the link in the email. Only after a click: mail scanners open links, and some run
 * scripts too. The token is in the fragment (#token=…), which browsers never send.
 */
export function EmailLinkForm() {
  const { signIn } = useMessages();
  const router = useRouter();
  const { submit, error, isPending } = useSubmit();
  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        const token = new URLSearchParams(window.location.hash.slice(1)).get('token') ?? '';
        submit(async () => {
          await postJson('/api/auth/email/verify', { token });
          router.replace('/login/two-factor');
        });
      }}
    >
      <p className="text-sm text-muted-foreground">{signIn.linkText}</p>
      <FormError text={error} />
      <SubmitButton isPending={isPending}>{signIn.continue}</SubmitButton>
      <Button asChild variant="link" size="inline">
        <Link href="/login">{signIn.otherWay}</Link>
      </Button>
    </form>
  );
}
