'use client';

import { PencilIcon, PlusIcon, Trash2Icon } from 'lucide-react';
import { useState } from 'react';

import { CreateBannedTermBodySchema } from '@celis/contracts';
import type { ApiLocale, BannedTerm } from '@celis/contracts';
import { formatMessage } from '@celis/i18n/admin';

import { useMessages } from '@/components/messages';
import { ConfirmDialog } from '@/components/settings/confirm-dialog';
import {
  Field,
  LANGUAGES,
  NOTHING_WRONG,
  TextField,
  wrongFields,
  wrongFieldsOf,
} from '@/components/settings/fields';
import { TermTest } from '@/components/settings/term-test';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogTitle,
} from '@/components/ui/dialog';
import { Select } from '@/components/ui/select';
import { postJson } from '@/lib/post';
import { useChange } from '@/lib/use-change';

/** The terms of one language. Everybody on the staff may look; seniors change them. */
export function TermsEditor({
  terms: list,
  locale,
  canEdit,
}: {
  terms: BannedTerm[];
  locale: ApiLocale;
  canEdit: boolean;
}) {
  const { terms, forms } = useMessages();
  const { change, isPending } = useChange();
  const [editing, setEditing] = useState<BannedTerm | 'new' | null>(null);
  const [deleting, setDeleting] = useState<BannedTerm | null>(null);
  return (
    <>
      {canEdit ? (
        <Button
          onClick={() => {
            setEditing('new');
          }}
        >
          <PlusIcon aria-hidden />
          {terms.add}
        </Button>
      ) : (
        <p className="text-sm text-muted-foreground">{terms.readOnly}</p>
      )}
      {list.length === 0 && <p className="mt-4 text-sm">{terms.empty}</p>}
      <ul className="mt-4 divide-y">
        {list.map((term) => (
          <li key={term.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
            <bdi lang={term.locale} className="font-medium">
              {term.kind === 'regex' ? <code>{term.pattern}</code> : term.pattern}
            </bdi>
            {term.kind === 'regex' && <Badge>{terms.regex}</Badge>}
            <Badge tone={term.action === 'block' ? 'bad' : 'warning'}>{terms[term.action]}</Badge>
            {canEdit && (
              <span className="ms-auto flex">
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-8"
                  aria-label={`${forms.edit}: ${term.pattern}`}
                  onClick={() => {
                    setEditing(term);
                  }}
                >
                  <PencilIcon aria-hidden />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-8"
                  aria-label={`${forms.delete}: ${term.pattern}`}
                  onClick={() => {
                    setDeleting(term);
                  }}
                >
                  <Trash2Icon aria-hidden />
                </Button>
              </span>
            )}
          </li>
        ))}
      </ul>
      {editing && (
        <TermDialog
          term={editing === 'new' ? undefined : editing}
          locale={locale}
          onClose={() => {
            setEditing(null);
          }}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title={formatMessage(terms.deleteTitle, { name: deleting.pattern })}
          text={terms.deleteText}
          action={forms.delete}
          isPending={isPending}
          onClose={() => {
            setDeleting(null);
          }}
          onConfirm={() => {
            change(() => postJson(`/api/banned-terms/${deleting.id}/delete`), {
              done: formatMessage(forms.deleted, { name: deleting.pattern }),
              onDone: () => {
                setDeleting(null);
              },
            });
          }}
        />
      )}
    </>
  );
}

function TermDialog({
  term,
  locale,
  onClose,
}: {
  term: BannedTerm | undefined;
  locale: ApiLocale;
  onClose: () => void;
}) {
  const { terms, forms, languages } = useMessages();
  const { change, isPending } = useChange();
  const [wrong, setWrong] = useState(NOTHING_WRONG);
  const [draft, setDraft] = useState<{
    locale: ApiLocale;
    kind: BannedTerm['kind'];
    pattern: string;
    action: BannedTerm['action'];
  }>(
    term
      ? { locale: term.locale, kind: term.kind, pattern: term.pattern, action: term.action }
      : { locale, kind: 'literal', pattern: '', action: 'review' },
  );
  const set = (changes: Partial<typeof draft>) => {
    setDraft((before) => ({ ...before, ...changes }));
  };
  const save = () => {
    const body = CreateBannedTermBodySchema.safeParse(draft);
    if (!body.success) {
      setWrong(wrongFields(body.error.issues));
      return;
    }
    setWrong(NOTHING_WRONG);
    change(
      () => postJson(term ? `/api/banned-terms/${term.id}/update` : '/api/banned-terms', body.data),
      {
        done: formatMessage(forms.saved, { name: body.data.pattern }),
        onDone: onClose,
        onError: ({ details }) => {
          setWrong(wrongFieldsOf(details));
          return false;
        },
      },
    );
  };
  return (
    <Dialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
    >
      <DialogContent
        closeLabel={forms.cancel}
        className="max-w-2xl"
        aria-describedby={undefined}
        onInteractOutside={(event) => {
          event.preventDefault();
        }}
      >
        <DialogTitle className="pe-8 text-lg font-semibold">
          {term ? terms.editTitle : terms.newTitle}
        </DialogTitle>
        <form
          noValidate
          className="mt-4 space-y-5"
          onSubmit={(event) => {
            event.preventDefault();
            save();
          }}
        >
          <TextField
            label={terms.pattern}
            hint={terms.patternHint}
            isWrong={wrong.has('pattern')}
            dir="auto"
            value={draft.pattern}
            onChange={(event) => {
              set({ pattern: event.target.value });
            }}
          />
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label={terms.language}>
              {(control) => (
                <Select
                  {...control}
                  value={draft.locale}
                  onChange={(event) => {
                    set({ locale: event.target.value as ApiLocale });
                  }}
                >
                  {LANGUAGES.map((language) => (
                    <option key={language} value={language}>
                      {languages[language]}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label={terms.kind}>
              {(control) => (
                <Select
                  {...control}
                  value={draft.kind}
                  onChange={(event) => {
                    set({ kind: event.target.value as BannedTerm['kind'] });
                  }}
                >
                  <option value="literal">{terms.literal}</option>
                  <option value="regex">{terms.regex}</option>
                </Select>
              )}
            </Field>
            <Field label={terms.action}>
              {(control) => (
                <Select
                  {...control}
                  value={draft.action}
                  onChange={(event) => {
                    set({ action: event.target.value as BannedTerm['action'] });
                  }}
                >
                  <option value="review">{terms.review}</option>
                  <option value="block">{terms.block}</option>
                </Select>
              )}
            </Field>
          </div>
          <TermTest term={draft} />
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">{forms.cancel}</Button>
            </DialogClose>
            <Button type="submit" disabled={isPending}>
              {forms.save}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
