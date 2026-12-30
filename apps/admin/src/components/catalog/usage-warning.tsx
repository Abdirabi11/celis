'use client';

import type { AttributeUsage } from '@celis/contracts';
import { formatMessage } from '@celis/i18n/admin';

import { useMessages } from '@/components/messages';

/** What to think about before a field or a choice goes away. */
export function UsageWarning({ usage }: { usage: AttributeUsage }) {
  const { attributes: texts } = useMessages();
  return (
    <div
      role="alert"
      className="mt-4 space-y-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950"
    >
      <p className="font-medium">{texts.inUse}</p>
      <ul className="list-disc space-y-1 ps-5">
        {usage.isRequired && <li>{texts.isRequired}</li>}
        {usage.listings > 0 && (
          <li>
            {formatMessage(texts.usedListings, {
              count: usage.listings,
              active: usage.activeListings,
            })}
          </li>
        )}
        {usage.savedSearches > 0 && (
          <li>{formatMessage(texts.usedSearches, { count: usage.savedSearches })}</li>
        )}
        <li>{texts.plan}</li>
        <li>{texts.kept}</li>
      </ul>
    </div>
  );
}
