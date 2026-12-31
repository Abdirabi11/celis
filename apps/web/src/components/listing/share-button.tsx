'use client';

import { Share2Icon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { Button } from '@/components/ui';

/** The share sheet of the phone, or the link on the clipboard where there is none. */
export function ShareButton({ title, url }: { title: string; url: string }) {
  const t = useTranslations('actions');
  const [result, setResult] = useState<'copied' | 'copyFailed' | null>(null);
  const share = async () => {
    setResult(null);
    // Not in every browser, whatever the types say.
    if ('share' in navigator) {
      try {
        await navigator.share({ title, url });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return; // Changed their mind.
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setResult('copied');
    } catch {
      setResult('copyFailed');
    }
  };
  return (
    <>
      <Button variant="outline" className="noscript:hidden" onClick={() => void share()}>
        <Share2Icon aria-hidden className="size-5" />
        {t('share')}
      </Button>
      <p role="status" className={result === null ? 'sr-only' : 'self-center text-sm'}>
        {result && t(result)}
      </p>
    </>
  );
}
