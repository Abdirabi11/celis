'use client';

import { formatMessage } from '@celis/i18n/admin';

import { useMessages } from '@/components/messages';
import { Notice } from '@/components/notice';
import { Button } from '@/components/ui/button';

/** Around every page; the menu stays usable. The reference is also in the server's log. */
export default function PanelError({ error, retry }: { error: unknown; retry: () => void }) {
  const { errors, common } = useMessages();
  const digest = error instanceof Error && 'digest' in error ? error.digest : undefined;
  return (
    <Notice title={errors.title} text={errors.text}>
      <Button
        onClick={() => {
          retry();
        }}
      >
        {common.tryAgain}
      </Button>
      {typeof digest === 'string' && (
        <p className="mt-6 text-xs text-muted-foreground">
          {formatMessage(errors.reference, { id: digest })}
        </p>
      )}
    </Notice>
  );
}
