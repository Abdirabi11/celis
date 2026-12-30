'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { OTP_RESEND_AFTER_SEC } from '@celis/contracts';
import { formatMessage } from '@celis/i18n/admin';

import { CodeInput } from '@/components/code-input';
import { FormError } from '@/components/form-error';
import { useMessages } from '@/components/messages';
import { SubmitButton } from '@/components/submit-button';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { postJson } from '@/lib/post';
import { useSubmit } from '@/lib/use-submit';

const field = (form: HTMLFormElement, name: string): string => {
  const value = new FormData(form).get(name);
  return typeof value === 'string' ? value.trim() : '';
};

export const twoFactorPath = (next: string): string =>
  next === '/' ? '/login/two-factor' : `/login/two-factor?next=${encodeURIComponent(next)}`;

/** The first factor. `next`: the page to open at the end. */
export function SignInForm({ next }: { next: string }) {
  const { signIn } = useMessages();
  return (
    <Tabs defaultValue="phone" className="space-y-5">
      <TabsList aria-label={signIn.title}>
        <TabsTrigger value="phone">{signIn.phone}</TabsTrigger>
        <TabsTrigger value="email">{signIn.email}</TabsTrigger>
      </TabsList>
      <TabsContent value="phone">
        <PhoneSignIn next={next} />
      </TabsContent>
      <TabsContent value="email">
        <EmailSignIn />
      </TabsContent>
    </Tabs>
  );
}

function PhoneSignIn({ next }: { next: string }) {
  const { signIn } = useMessages();
  const router = useRouter();
  const [phone, setPhone] = useState('');
  const [sentAt, setSentAt] = useState<number | null>(null);
  const { submit, error, isPending } = useSubmit();

  const sendCode = (number: string) => {
    submit(async () => {
      await postJson('/api/auth/otp/request', { phone: number });
      setPhone(number);
      setSentAt(Date.now());
    });
  };

  if (sentAt === null) {
    return (
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          sendCode(field(event.currentTarget, 'phone'));
        }}
      >
        <div className="space-y-2">
          <Label htmlFor="phone">{signIn.phoneLabel}</Label>
          <Input
            id="phone"
            name="phone"
            type="tel"
            autoComplete="tel"
            placeholder="061 234 5678"
            required
            defaultValue={phone}
          />
        </div>
        <FormError text={error} />
        <SubmitButton isPending={isPending}>{signIn.sendCode}</SubmitButton>
      </form>
    );
  }
  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        const code = field(event.currentTarget, 'code');
        submit(async () => {
          await postJson('/api/auth/otp/verify', { phone, code });
          router.replace(twoFactorPath(next));
        });
      }}
    >
      <p className="text-sm text-muted-foreground">{formatMessage(signIn.codeSent, { phone })}</p>
      <CodeInput id="otp" label={signIn.codeLabel} autoFocus />
      <FormError text={error} />
      <SubmitButton isPending={isPending}>{signIn.continue}</SubmitButton>
      <div className="flex justify-between gap-4">
        <Button
          type="button"
          variant="link"
          size="inline"
          onClick={() => {
            setSentAt(null);
          }}
        >
          {signIn.otherNumber}
        </Button>
        <ResendButton
          key={sentAt}
          isPending={isPending}
          onClick={() => {
            sendCode(phone);
          }}
        />
      </div>
    </form>
  );
}

/** Give it a new `key` for each code: the wait starts when it appears. */
function ResendButton({ isPending, onClick }: { isPending: boolean; onClick: () => void }) {
  const { signIn } = useMessages();
  const [seconds, setSeconds] = useState(OTP_RESEND_AFTER_SEC);
  useEffect(() => {
    const until = Date.now() + OTP_RESEND_AFTER_SEC * 1000;
    const timer = setInterval(() => {
      const left = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      setSeconds(left);
      if (left === 0) clearInterval(timer);
    }, 1000);
    return () => {
      clearInterval(timer);
    };
  }, []);
  return (
    <Button
      type="button"
      variant="link"
      size="inline"
      disabled={isPending || seconds > 0}
      onClick={onClick}
    >
      {seconds > 0 ? formatMessage(signIn.resendIn, { seconds }) : signIn.resend}
    </Button>
  );
}

function EmailSignIn() {
  const { signIn } = useMessages();
  const [sentTo, setSentTo] = useState<string | null>(null);
  const { submit, error, isPending } = useSubmit();

  if (sentTo !== null) {
    return (
      <div role="status" className="space-y-2">
        <h2 className="font-semibold">{signIn.linkSentTitle}</h2>
        <p className="text-sm text-muted-foreground">
          {formatMessage(signIn.linkSent, { email: sentTo })}
        </p>
      </div>
    );
  }
  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        const email = field(event.currentTarget, 'email');
        submit(async () => {
          await postJson('/api/auth/email/request', { email });
          setSentTo(email);
        });
      }}
    >
      <div className="space-y-2">
        <Label htmlFor="email">{signIn.emailLabel}</Label>
        <Input id="email" name="email" type="email" autoComplete="email" required />
      </div>
      <FormError text={error} />
      <SubmitButton isPending={isPending}>{signIn.sendLink}</SubmitButton>
    </form>
  );
}
