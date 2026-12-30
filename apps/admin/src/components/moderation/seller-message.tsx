'use client';

import { textDirection } from '@celis/i18n';
import type { Locale } from '@celis/i18n';
import { formatMessage } from '@celis/i18n/admin';
import { renderNotification } from '@celis/i18n/notifications';
import type { RenderableNotification } from '@celis/i18n/notifications';

import { useMessages } from '@/components/messages';

/** What the person will read, rendered by the code that also sends it. */
export function SellerMessage({
  content,
  locale,
}: {
  /** null: no reason chosen yet. */
  content: RenderableNotification | null;
  locale: Locale;
}) {
  const { decision, languages } = useMessages();
  const message = content && renderNotification(content, locale);
  return (
    <section aria-label={decision.message} className="rounded-md border bg-muted/50 p-3 text-sm">
      <h3 className="text-xs font-medium text-muted-foreground">
        {decision.message}
        {message &&
          ` · ${formatMessage(decision.messageLanguage, { language: languages[locale] })}`}
      </h3>
      {message ? (
        <div
          lang={locale}
          dir={textDirection(locale)}
          data-testid="seller-message"
          className="mt-2"
        >
          <p className="font-medium">{message.title}</p>
          <p className="mt-0.5">{message.body}</p>
        </div>
      ) : (
        <p className="mt-2 text-muted-foreground">{decision.chooseReason}</p>
      )}
    </section>
  );
}
