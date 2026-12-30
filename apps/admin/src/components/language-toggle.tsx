'use client';

import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { toast } from 'sonner';

import { ADMIN_LOCALES } from '@celis/i18n/admin';
import type { AdminLocale } from '@celis/i18n/admin';

import { errorText, useLocale, useMessages } from '@/components/messages';
import { postJson } from '@/lib/post';
import { cn } from '@/lib/utils';

/** Each language in its own words. */
const NAMES: Record<AdminLocale, string> = { en: 'English', so: 'Soomaali' };

export function LanguageToggle() {
  const messages = useMessages();
  const current = useLocale();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const choose = (locale: AdminLocale) => {
    startTransition(async () => {
      try {
        await postJson('/api/locale', { locale });
        router.refresh();
      } catch (error) {
        toast.error(errorText(messages, error));
      }
    });
  };

  return (
    <div role="group" aria-label={messages.common.language} className="flex rounded-md border">
      {ADMIN_LOCALES.map((locale) => (
        <button
          key={locale}
          type="button"
          lang={locale}
          aria-pressed={locale === current}
          disabled={isPending}
          onClick={() => {
            if (locale !== current) choose(locale);
          }}
          className={cn(
            'h-9 px-3 text-sm outline-none first:rounded-s-md last:rounded-e-md focus-visible:ring-2 focus-visible:ring-ring',
            locale === current ? 'bg-accent font-medium text-accent-foreground' : 'bg-card',
          )}
        >
          {NAMES[locale]}
        </button>
      ))}
    </div>
  );
}
