'use client';

import { ArrowDownIcon, ArrowUpIcon } from 'lucide-react';
import { useId } from 'react';

import type { ValidationIssue } from '@celis/contracts';
import { formatMessage } from '@celis/i18n/admin';

import { useMessages } from '@/components/messages';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

import type { ComponentProps, ReactNode } from 'react';

/** Paths of wrong fields, from our own check or from the API. */
export type Wrong = ReadonlySet<string>;
export const NOTHING_WRONG: Wrong = new Set();

export const wrongFields = (issues: readonly { path: string | readonly PropertyKey[] }[]): Wrong =>
  new Set(issues.map(({ path }) => (typeof path === 'string' ? path : path.map(String).join('.'))));

/** The wrong fields in an error answer; empty for other errors. */
export function wrongFieldsOf(details: unknown): Wrong {
  return Array.isArray(details) ? wrongFields(details as ValidationIssue[]) : NOTHING_WRONG;
}

/** A label with its control, hint and error. `children` gets what connects them. */
export function Field({
  label,
  hint,
  isWrong = false,
  className,
  children,
}: {
  label: string;
  hint?: string | undefined;
  isWrong?: boolean | undefined;
  className?: string;
  children: (props: {
    id: string;
    'aria-invalid': boolean;
    'aria-describedby': string | undefined;
  }) => ReactNode;
}) {
  const { forms } = useMessages();
  const id = useId();
  const text = isWrong ? [forms.check, hint].filter(Boolean).join(' ') : hint;
  return (
    <div className={cn('space-y-1', className)}>
      <Label htmlFor={id}>{label}</Label>
      {children({
        id,
        'aria-invalid': isWrong,
        'aria-describedby': text ? `${id}-hint` : undefined,
      })}
      {text && (
        <p
          id={`${id}-hint`}
          className={cn('text-xs', isWrong ? 'text-destructive' : 'text-muted-foreground')}
        >
          {text}
        </p>
      )}
    </div>
  );
}

export function TextField({
  label,
  hint,
  isWrong,
  className,
  ...props
}: { label: string; hint?: string; isWrong?: boolean } & ComponentProps<'input'>) {
  return (
    <Field label={label} hint={hint} isWrong={isWrong} className={className ?? ''}>
      {(control) => <Input {...control} {...props} />}
    </Field>
  );
}

export function CheckField({
  label,
  hint,
  ...props
}: { label: string; hint?: string } & Omit<ComponentProps<'input'>, 'type'>) {
  const id = useId();
  return (
    <div className="flex items-start gap-2">
      <input
        id={id}
        type="checkbox"
        aria-describedby={hint ? `${id}-hint` : undefined}
        className="mt-1 size-4 shrink-0 accent-primary"
        {...props}
      />
      <div>
        <Label htmlFor={id}>{label}</Label>
        {hint && (
          <p id={`${id}-hint`} className="text-xs text-muted-foreground">
            {hint}
          </p>
        )}
      </div>
    </div>
  );
}

export interface Names {
  so: string;
  en: string;
  ar: string;
}
export const NO_NAMES: Names = { so: '', en: '', ar: '' };
export const toNames = (names: { so: string; en: string | null; ar: string | null }): Names => ({
  so: names.so,
  en: names.en ?? '',
  ar: names.ar ?? '',
});
/** Empty means "no translation". */
export const fromNames = ({ so, en, ar }: Names) => ({
  so,
  en: en.trim() === '' ? null : en,
  ar: ar.trim() === '' ? null : ar,
});

export const LANGUAGES = ['so', 'en', 'ar'] as const;

/** The same text in all languages of the apps. `path`: where errors about them are. */
export function NamesFields({
  value,
  onChange,
  onBlur,
  wrong,
  path,
  areAllNeeded = false,
}: {
  value: Names;
  onChange: (names: Names) => void;
  onBlur?: () => void;
  wrong: Wrong;
  path: string;
  areAllNeeded?: boolean;
}) {
  const { forms, languages } = useMessages();
  return (
    <fieldset className="space-y-1">
      <legend className="text-sm font-medium">{forms.name}</legend>
      <div className="grid gap-3 sm:grid-cols-3">
        {LANGUAGES.map((language) => (
          <TextField
            key={language}
            label={languages[language]}
            lang={language}
            dir={language === 'ar' ? 'rtl' : 'ltr'}
            value={value[language]}
            isWrong={wrong.has(`${path}.${language}`)}
            onBlur={onBlur}
            onChange={(event) => {
              onChange({ ...value, [language]: event.target.value });
            }}
          />
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        {areAllNeeded ? forms.allNames : forms.nameHint}
      </p>
    </fieldset>
  );
}

/** Works with a keyboard and on a phone, unlike dragging. */
export function MoveButtons({
  name,
  index,
  count,
  isDisabled,
  onMove,
}: {
  name: string;
  index: number;
  count: number;
  isDisabled?: boolean;
  onMove: (to: number) => void;
}) {
  const { forms } = useMessages();
  return (
    <>
      {(
        [
          [forms.moveUp, index - 1, ArrowUpIcon],
          [forms.moveDown, index + 1, ArrowDownIcon],
        ] as const
      ).map(([label, to, Icon]) => (
        <Button
          key={label}
          type="button"
          variant="ghost"
          size="icon"
          className="size-8"
          aria-label={formatMessage(label, { name })}
          disabled={isDisabled === true || to < 0 || to >= count}
          onClick={() => {
            onMove(to);
          }}
        >
          <Icon aria-hidden />
        </Button>
      ))}
    </>
  );
}

export function moved<T>(list: readonly T[], from: number, to: number): T[] {
  const next = [...list];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}
