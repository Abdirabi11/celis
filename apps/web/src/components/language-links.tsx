'use client';

import { usePathname } from 'next/navigation';

import { LOCALES } from '@celis/i18n/locales';

/**
 * The page that is open, in the other languages. Plain links, because a new language changes the
 * whole document. The proxy remembers the choice in a cookie.
 */
export function LanguageLinks({
  locale,
  names,
}: {
  locale: string;
  names: Record<string, string>;
}) {
  const [, , ...rest] = usePathname().split('/');
  return (
    <ul className="-mx-3 flex flex-wrap">
      {LOCALES.map((other) => (
        <li key={other}>
          <a
            href={`/${[other, ...rest].join('/')}`}
            hrefLang={other}
            lang={other}
            aria-current={other === locale ? 'true' : undefined}
            // Filters of a search stay. Not in `href`: this part of the page is made without knowing them.
            onClick={({ currentTarget }) => {
              currentTarget.search = window.location.search;
            }}
            // The system's font: one word is not worth loading the Arabic one.
            className="inline-flex min-h-tap items-center rounded-md px-3 font-[system-ui] text-primary underline-offset-4 hover:underline aria-[current=true]:font-semibold aria-[current=true]:text-ink"
          >
            {names[other]}
          </a>
        </li>
      ))}
    </ul>
  );
}
