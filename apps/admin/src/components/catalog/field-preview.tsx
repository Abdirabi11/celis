'use client';

import { useId, useState } from 'react';

import { attributeIssues, AttributeSchemaSchema, validateAttributes } from '@celis/contracts';
import type { AttributeIssue, AttributeSchema, LocalizedNames } from '@celis/contracts';
import { formatMessage } from '@celis/i18n/admin';

import { useLocale, useMessages } from '@/components/messages';
import { LANGUAGES } from '@/components/settings/fields';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { nameIn } from '@/lib/settings';

import type { AttributeDraft } from './attribute-dialog';

interface Body {
  labels: LocalizedNames;
  unit: string | null;
  validation: Record<string, number | boolean>;
  options: { value: string; labels: LocalizedNames }[];
}
type Language = (typeof LANGUAGES)[number];

/** The draft as the apps would get it. null: not complete enough yet. */
function toSchema(draft: AttributeDraft, body: Body, language: Language): AttributeSchema | null {
  if (attributeIssues(draft.type, body).length > 0) return null;
  const parsed = AttributeSchemaSchema.safeParse({
    key: draft.key || 'field',
    type: draft.type,
    label: nameIn(body.labels, language),
    required: draft.required,
    filterable: draft.filterable,
    unit: body.unit,
    sortOrder: 0,
    validation: body.validation,
    options: body.options.map(({ value, labels }) => ({
      value,
      label: nameIn(labels, language) || value,
    })),
  });
  return parsed.success ? parsed.data : null;
}

/** The field as sellers see it, with the check that the apps and the API run. */
export function FieldPreview({ draft, body }: { draft: AttributeDraft; body: Body }) {
  const { attributes: texts, attributeIssues: issues, languages, forms } = useMessages();
  const locale = useLocale();
  const id = useId();
  const [language, setLanguage] = useState<Language>(locale);
  /** As typed, for each type: switching between them starts empty. */
  const [typed, setTyped] = useState<{ type: string; value: string | string[] }>({
    type: draft.type,
    value: '',
  });
  const value = typed.type === draft.type ? typed.value : '';
  const schema = toSchema(draft, body, language);

  let result: AttributeIssue | 'ok' | null = null;
  if (schema) {
    const answer = validateAttributes([schema], { [schema.key]: toValue(schema, value) });
    result = answer.ok ? 'ok' : (answer.issues[0] ?? null);
  }
  const setValue = (next: string | string[]) => {
    setTyped({ type: draft.type, value: next });
  };
  const text = typeof value === 'string' ? value : '';

  return (
    <section aria-label={texts.preview} className="rounded-md border bg-muted/50 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-medium">{texts.preview}</h3>
          <p className="text-xs text-muted-foreground">{texts.previewHint}</p>
        </div>
        <Select
          aria-label={texts.previewLanguage}
          className="w-auto"
          value={language}
          onChange={(event) => {
            setLanguage(event.target.value as Language);
          }}
        >
          {LANGUAGES.map((option) => (
            <option key={option} value={option}>
              {languages[option]}
            </option>
          ))}
        </Select>
      </div>
      {schema && (
        <div
          lang={language}
          dir={language === 'ar' ? 'rtl' : 'ltr'}
          className="mt-3 max-w-sm space-y-1 rounded-md bg-card p-3"
        >
          <Label htmlFor={id}>
            {schema.label || '…'}
            {schema.unit && ` (${schema.unit})`}
            {schema.required && <span className="text-destructive"> *</span>}
          </Label>
          {schema.type === 'enum' || schema.type === 'bool' ? (
            <Select
              id={id}
              value={text}
              onChange={(event) => {
                setValue(event.target.value);
              }}
            >
              <option value="" />
              {(schema.type === 'enum'
                ? schema.options
                : [
                    { value: 'true', label: forms.yes },
                    { value: 'false', label: forms.no },
                  ]
              ).map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          ) : schema.type === 'multi_enum' ? (
            <div id={id} role="group" aria-label={schema.label} className="space-y-1">
              {schema.options.map((option) => (
                <label key={option.value} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="size-4 accent-primary"
                    checked={value.includes(option.value)}
                    onChange={(event) => {
                      const chosen = Array.isArray(value) ? value : [];
                      setValue(
                        event.target.checked
                          ? [...chosen, option.value]
                          : chosen.filter((other) => other !== option.value),
                      );
                    }}
                  />
                  {option.label}
                </label>
              ))}
            </div>
          ) : (
            <Input
              id={id}
              inputMode={schema.type === 'text' ? 'text' : 'decimal'}
              value={text}
              onChange={(event) => {
                setValue(event.target.value);
              }}
            />
          )}
        </div>
      )}
      <p role="status" className="mt-2 text-sm text-muted-foreground">
        {result === 'ok'
          ? texts.accepted
          : result && formatMessage(issues[result.code], { limit: result.limit ?? '' })}
      </p>
    </section>
  );
}

/** What the apps send for this input. */
function toValue(schema: AttributeSchema, value: string | string[]): unknown {
  if (typeof value !== 'string' || value.trim() === '') return value;
  switch (schema.type) {
    case 'int':
    case 'decimal':
      return Number(value);
    case 'bool':
      return value === 'true';
    default:
      return value;
  }
}
