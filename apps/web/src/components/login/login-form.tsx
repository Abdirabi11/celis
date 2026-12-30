'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { Button } from '@/components/ui';

import { EmailSignIn } from './email-sign-in';
import { PhoneSignIn } from './phone-sign-in';

import type { Versions } from './consent-form';

/** By phone, or by email for those who prefer it. */
export function LoginForm({ next, versions }: { next: string; versions: Versions }) {
  const t = useTranslations('login');
  const [method, setMethod] = useState<'phone' | 'email'>('phone');
  /** Another method is offered only at the start, not in the middle of one. */
  const [isStart, setIsStart] = useState(true);
  return (
    <div className="space-y-5">
      {method === 'phone' ? (
        <PhoneSignIn next={next} versions={versions} onStart={setIsStart} />
      ) : (
        <EmailSignIn onStart={setIsStart} />
      )}
      {isStart && (
        <Button
          variant="outline"
          className="w-full"
          onClick={() => {
            setMethod(method === 'phone' ? 'email' : 'phone');
          }}
        >
          {method === 'phone' ? t('useEmail') : t('usePhone')}
        </Button>
      )}
    </div>
  );
}
