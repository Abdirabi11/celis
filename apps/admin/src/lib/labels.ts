import type { ListingStatus, UserStatus } from '@celis/contracts';

import type { Tone } from '@/components/ui/badge';

/** A text by code. Codes that are newer than this app are shown as they are. */
export function labelOf(texts: Record<string, string>, code: string): string {
  return texts[code] ?? code.replaceAll('_', ' ');
}

export const STATUS_TONES: Record<ListingStatus | UserStatus, Tone> = {
  draft: 'neutral',
  pending_review: 'warning',
  active: 'good',
  rejected: 'bad',
  sold: 'neutral',
  expired: 'neutral',
  removed: 'bad',
  limited: 'warning',
  suspended: 'bad',
  banned: 'bad',
  deleted: 'neutral',
};
