'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

import { Button } from '@/components/ui';

/** Counts down first. Give it a new `key` after each message to start again. */
export function ResendButton({
  label,
  waitSec,
  disabled,
  onClick,
}: {
  label: string;
  waitSec: number;
  disabled: boolean;
  onClick: () => void;
}) {
  const t = useTranslations('login');
  const [left, setLeft] = useState(waitSec);
  const isWaiting = left > 0;
  useEffect(() => {
    if (!isWaiting) return;
    // By the clock: browsers slow timers down while the tab is hidden, and people read their SMS.
    const until = Date.now() + waitSec * 1000;
    const timer = setInterval(() => {
      setLeft(Math.max(0, Math.ceil((until - Date.now()) / 1000)));
    }, 1000);
    return () => {
      clearInterval(timer);
    };
  }, [isWaiting, waitSec]);
  return (
    <Button variant="link" disabled={disabled || isWaiting} onClick={onClick}>
      {isWaiting ? t('resendIn', { seconds: left }) : label}
    </Button>
  );
}
