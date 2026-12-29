import { describe, expect, it } from 'vitest';

import { MODERATION_REASONS, moderationReasonText } from './moderation.js';

import { LOCALES } from './index.js';

import type { ModerationReason } from './moderation.js';

describe('moderation reasons', () => {
  it.each(LOCALES)('has a different text for each reason in %s', (locale) => {
    const reasons = Object.keys(MODERATION_REASONS) as ModerationReason[];
    const texts = reasons.map((reason) => moderationReasonText(reason, locale));
    expect(new Set(texts).size).toBe(reasons.length);
    expect(texts.every((text) => text.length > 10)).toBe(true);
  });
});
