'use client';

import type { ModerationCase } from '@celis/contracts';
import { formatMessage } from '@celis/i18n/admin';

import { useMessages } from '@/components/messages';
import { Badge } from '@/components/ui/badge';
import { labelOf } from '@/lib/labels';

/** What the checks and reports found. `details` is open-ended: unknown findings are left out. */
export function Findings({ item }: { item: Pick<ModerationCase, 'details' | 'source'> }) {
  const { findings, reportReasons } = useMessages();
  const { reasons, terms, reports, autoHidden } = item.details;
  const texts = [
    ...(Array.isArray(reasons) ? reasons : [])
      // The source says it already.
      .filter((reason) => !(reason === 'new_seller' && item.source === 'new_user'))
      .map((reason) => {
        const label = labelOf(findings, String(reason));
        return reason === 'suspicious_term' && Array.isArray(terms) && terms.length > 0
          ? `${label}: ${terms.map(String).join(', ')}`
          : label;
      }),
    ...(reports && typeof reports === 'object' ? Object.entries(reports) : []).map(
      ([reason, count]) =>
        formatMessage(findings.reported, {
          count: Number(count),
          reason: labelOf(reportReasons, reason),
        }),
    ),
    ...(autoHidden === true ? [findings.autoHidden] : []),
  ];
  if (texts.length === 0) return null;
  return (
    <ul aria-label={findings.title} className="flex flex-wrap gap-1.5">
      {texts.map((text) => (
        <li key={text}>
          <Badge tone="warning" className="whitespace-normal">
            {text}
          </Badge>
        </li>
      ))}
    </ul>
  );
}
