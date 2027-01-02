'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

import type { Draft } from '@celis/selling/machine';
import { draftKey } from '@celis/selling/store';

import { PhotoPicture } from '@/components/selling/photo-picture';
import { buttonClass } from '@/components/ui';
import { browserDrafts } from '@/lib/selling/store';

/** The draft that is not complete enough for the API yet, or could not be sent. */
export function LocalDraft({ userId }: { userId: string }) {
  const t = useTranslations('mine');
  const locale = useLocale();
  const [draft, setDraft] = useState<Draft | null>(null);
  useEffect(() => {
    let isOver = false;
    const load = async () => {
      const stored = await browserDrafts.get(draftKey(userId, null));
      // With an ID it is in the list below.
      if (!stored || stored.draft.listingId !== null) return;
      // Brings the rules of all forms along: only for those who have a draft.
      const { hasContent } = await import('@celis/selling/machine');
      if (!isOver && hasContent(stored.draft)) setDraft(stored.draft);
    };
    load().catch(() => undefined);
    return () => {
      isOver = true;
    };
  }, [userId]);
  if (!draft) return null;
  const [cover] = draft.photos;
  return (
    <article className="flex items-center gap-3 rounded-lg border bg-surface p-3">
      {cover && (
        <div className="size-16 shrink-0 overflow-hidden rounded-md">
          <PhotoPicture photo={cover} alt="" />
        </div>
      )}
      <div className="min-w-0 flex-1">
        <h2 className="font-semibold break-words">
          <bdi>{draft.form.title.trim() || t('untitled')}</bdi>
        </h2>
        <p className="text-sm text-ink-muted">{t('onThisPhone')}</p>
      </div>
      <a href={`/${locale}/post`} className={buttonClass()}>
        {t('continueDraft')}
      </a>
    </article>
  );
}
