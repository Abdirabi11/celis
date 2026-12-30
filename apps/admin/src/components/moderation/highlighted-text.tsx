'use client';

import { formatMessage } from '@celis/i18n/admin';

import { useMessages } from '@/components/messages';

import type { ReactNode } from 'react';

export interface Mark {
  start: number;
  end: number;
  pattern: string;
  action: 'block' | 'review';
}

/** The seller's text with banned terms marked. Overlapping marks: the first, longest one wins. */
export function HighlightedText({ text, marks }: { text: string; marks: readonly Mark[] }) {
  const { review } = useMessages();
  const parts: ReactNode[] = [];
  let position = 0;
  for (const mark of [...marks].sort((a, b) => a.start - b.start || b.end - a.end)) {
    if (mark.start < position) continue;
    const label = formatMessage(mark.action === 'block' ? review.blockedTerm : review.reviewTerm, {
      pattern: mark.pattern,
    });
    parts.push(
      text.slice(position, mark.start),
      <mark
        key={mark.start}
        title={label}
        className={
          mark.action === 'block'
            ? 'rounded-xs bg-red-200 px-0.5 font-semibold text-red-950'
            : 'rounded-xs bg-amber-200 px-0.5 font-semibold text-amber-950'
        }
      >
        {text.slice(mark.start, mark.end)}
      </mark>,
    );
    position = mark.end;
  }
  parts.push(text.slice(position));
  // The seller writes in any language, whatever the page is in.
  return <bdi>{parts}</bdi>;
}
