'use client';

import { useState } from 'react';

import type { BannedTermsTest } from '@celis/contracts';
import { formatMessage } from '@celis/i18n/admin';

import { FormError } from '@/components/form-error';
import { useMessages } from '@/components/messages';
import { HighlightedText } from '@/components/moderation/highlighted-text';
import { Field } from '@/components/settings/fields';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { postJson } from '@/lib/post';
import { useSubmit } from '@/lib/use-submit';

/** Tries a text with the saved list, or with a term that is not saved yet. */
export function TermTest({
  term,
}: {
  term?: { kind: 'literal' | 'regex'; pattern: string; action: 'block' | 'review' };
}) {
  const { terms } = useMessages();
  const { submit, error, isPending } = useSubmit();
  const [text, setText] = useState('');
  const [result, setResult] = useState<BannedTermsTest | null>(null);
  // An answer about another text or term would mislead.
  const [asked, setAsked] = useState('');
  const question = JSON.stringify([text, term?.kind, term?.pattern]);
  const shown = asked === question ? result : null;

  const marks = (shown?.matches ?? []).map(({ start, end, pattern, action }) => ({
    start,
    end,
    pattern,
    action: action ?? term?.action ?? 'review',
  }));
  const patterns = [...new Set(marks.map(({ pattern }) => pattern))];
  return (
    <section aria-label={terms.testTitle} className="space-y-3">
      <Field label={terms.testText} hint={term ? terms.testNewHint : terms.testHint}>
        {(control) => (
          <Textarea
            {...control}
            dir="auto"
            maxLength={5000}
            value={text}
            onChange={(event) => {
              setText(event.target.value);
            }}
          />
        )}
      </Field>
      <Button
        type="button"
        variant="outline"
        disabled={isPending || text === '' || term?.pattern === ''}
        onClick={() => {
          submit(async () => {
            const body = {
              text,
              ...(term ? { term: { kind: term.kind, pattern: term.pattern } } : {}),
            };
            setResult((await postJson('/api/banned-terms/test', body)) as BannedTermsTest);
            setAsked(question);
          });
        }}
      >
        {terms.test}
      </Button>
      <FormError text={error} />
      <div role="status" className="space-y-2 text-sm">
        {shown && (
          <>
            <p className="font-medium">
              {marks.length === 0
                ? terms.noMatch
                : `${formatMessage(terms.matches, { count: marks.length })} — ${
                    marks.some(({ action }) => action === 'block')
                      ? terms.wouldBlock
                      : terms.wouldReview
                  }`}
            </p>
            {marks.length > 0 && (
              <>
                <p className="rounded-md bg-muted p-3 whitespace-pre-wrap">
                  <HighlightedText text={shown.text} marks={marks} />
                </p>
                <p className="text-muted-foreground">
                  {formatMessage(terms.found, { pattern: patterns.join(', ') })}
                </p>
              </>
            )}
          </>
        )}
      </div>
    </section>
  );
}
