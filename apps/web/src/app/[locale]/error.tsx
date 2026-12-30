'use client';

import { CloudOffIcon } from 'lucide-react';

import { useErrorTexts } from '@/components/error-texts';
import { Button, EmptyState } from '@/components/ui';

/** Most often the API or the connection is down. */
export default function ErrorPage({ retry }: { retry: () => void }) {
  const texts = useErrorTexts();
  return (
    <EmptyState icon={<CloudOffIcon />} title={texts?.title ?? 'Celis'} text={texts?.text ?? ''}>
      <Button
        onClick={() => {
          retry();
        }}
      >
        {texts?.retry ?? '↻'}
      </Button>
    </EmptyState>
  );
}
