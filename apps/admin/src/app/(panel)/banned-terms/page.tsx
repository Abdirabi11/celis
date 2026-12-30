import Form from 'next/form';
import Link from 'next/link';

import { BannedTermsQuerySchema } from '@celis/contracts';

import { TermTest } from '@/components/settings/term-test';
import { TermsEditor } from '@/components/settings/terms-editor';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { hasRole } from '@/lib/access';
import { first } from '@/lib/search-params';
import type { SearchParams } from '@/lib/search-params';
import { cn } from '@/lib/utils';
import { getMessages } from '@/server/messages';
import { callApi, openSection } from '@/server/staff';

const LOCALES = ['so', 'en', 'ar'] as const;

export default async function BannedTermsPage({ searchParams }: { searchParams: SearchParams }) {
  const { user } = await openSection('/banned-terms');
  const { nav, terms, forms, languages } = await getMessages();
  const params = first(await searchParams);
  const locale = LOCALES.find((known) => known === params.locale) ?? 'so';
  const query = BannedTermsQuerySchema.safeParse({ ...params, locale, limit: 100 });
  const { q, cursor } = query.data ?? {};
  const page = await callApi('GET /v1/admin/banned-terms', {
    query: { locale, q, cursor, limit: 100 },
  });
  const address = (changes: Record<string, string>) =>
    `/banned-terms?${new URLSearchParams({ locale, ...(q ? { q } : {}), ...changes }).toString()}`;
  return (
    <>
      <h1 className="text-2xl font-semibold">{nav.bannedTerms}</h1>
      <p className="mt-1 mb-6 max-w-prose text-sm text-muted-foreground">{terms.hint}</p>
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <Card>
          <nav aria-label={terms.language} className="mb-4 flex gap-1 rounded-lg bg-muted p-1">
            {LOCALES.map((language) => (
              <Link
                key={language}
                href={`/banned-terms?locale=${language}`}
                aria-current={language === locale ? 'page' : undefined}
                className={cn(
                  'flex-1 rounded-md py-2 text-center text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  language === locale ? 'bg-card shadow-xs' : 'text-muted-foreground',
                )}
              >
                {languages[language]}
              </Link>
            ))}
          </nav>
          <Form action="/banned-terms" className="mb-4 flex gap-2">
            <input type="hidden" name="locale" value={locale} />
            <Input
              key={`${locale}-${q ?? ''}`}
              name="q"
              dir="auto"
              aria-label={terms.search}
              placeholder={terms.search}
              defaultValue={q}
              maxLength={100}
            />
            <Button type="submit" variant="outline">
              {forms.filter}
            </Button>
          </Form>
          <TermsEditor
            key={locale}
            terms={page.terms}
            locale={locale}
            canEdit={hasRole(user.role, 'senior_moderator')}
          />
          {page.nextCursor && (
            <Button asChild variant="outline" className="mt-4">
              <Link href={address({ cursor: page.nextCursor })}>{forms.nextPage}</Link>
            </Button>
          )}
        </Card>
        <Card>
          <h2 className="mb-3 font-medium">{terms.testTitle}</h2>
          <TermTest />
        </Card>
      </div>
    </>
  );
}
