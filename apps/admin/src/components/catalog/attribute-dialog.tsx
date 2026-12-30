'use client';

import { PlusIcon, XIcon } from 'lucide-react';
import { useState } from 'react';

import {
  ATTRIBUTE_TYPES,
  attributeIssues,
  CreateAttributeBodySchema,
  hasOptions,
  UpdateAttributeBodySchema,
} from '@celis/contracts';
import type { AdminAttribute, AttributeType, AttributeUsage } from '@celis/contracts';
import { formatMessage } from '@celis/i18n/admin';

import { FieldPreview } from '@/components/catalog/field-preview';
import { UsageWarning } from '@/components/catalog/usage-warning';
import { useLocale, useMessages } from '@/components/messages';
import {
  CheckField,
  Field,
  fromNames,
  LANGUAGES,
  MoveButtons,
  moved,
  NamesFields,
  NO_NAMES,
  NOTHING_WRONG,
  TextField,
  toNames,
  wrongFields,
  wrongFieldsOf,
} from '@/components/settings/fields';
import type { Names, Wrong } from '@/components/settings/fields';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { postJson } from '@/lib/post';
import { nameIn, toNumber, toSlug } from '@/lib/settings';
import { useChange } from '@/lib/use-change';

export interface DraftOption {
  /** For React: values change while somebody types. */
  id: number;
  value: string;
  labels: Names;
  /** Stored already: listings use its value. */
  isStored: boolean;
}
/** What is in the form, as typed. */
export interface AttributeDraft {
  key: string;
  type: AttributeType;
  labels: Names;
  required: boolean;
  filterable: boolean;
  unit: string;
  /** Number rules by name; empty: no rule. */
  rules: Record<string, string>;
  mustBe: boolean;
  options: DraftOption[];
}

/** Rules with a number, by type. */
const NUMBER_RULES = {
  int: ['min', 'max'],
  decimal: ['min', 'max'],
  text: ['minLength', 'maxLength'],
  enum: [],
  multi_enum: [],
  bool: [],
} as const satisfies Record<AttributeType, readonly string[]>;

function toDraft(attribute: AdminAttribute | undefined): AttributeDraft {
  return {
    key: attribute?.key ?? '',
    type: attribute?.type ?? 'enum',
    labels: attribute ? toNames(attribute.labels) : NO_NAMES,
    required: attribute?.required ?? false,
    filterable: attribute?.filterable ?? false,
    unit: attribute?.unit ?? '',
    rules: Object.fromEntries(
      Object.entries(attribute?.validation ?? {})
        .filter(([, rule]) => typeof rule === 'number')
        .map(([rule, value]) => [rule, String(value)]),
    ),
    mustBe: attribute?.validation.mustBe === true,
    options: attribute
      ? attribute.options.map(({ value, labels }, id) => ({
          id,
          value,
          labels: toNames(labels),
          isStored: true,
        }))
      : [{ id: 0, value: '', labels: NO_NAMES, isStored: false }],
  };
}

/** The part of the draft that belongs to its type. */
export function rulesOf(draft: AttributeDraft): Record<string, number | boolean> {
  if (draft.type === 'bool') return draft.mustBe ? { mustBe: true } : {};
  return Object.fromEntries(
    NUMBER_RULES[draft.type].flatMap((rule): [string, number][] => {
      const value = toNumber(draft.rules[rule] ?? '');
      return value === null ? [] : [[rule, value]];
    }),
  );
}

function toBody(draft: AttributeDraft) {
  return {
    labels: fromNames(draft.labels),
    required: draft.required,
    filterable: draft.filterable,
    unit: draft.unit.trim() === '' ? null : draft.unit,
    validation: rulesOf(draft),
    options: hasOptions(draft.type)
      ? draft.options.map(({ value, labels }) => ({ value, labels: fromNames(labels) }))
      : [],
  };
}

export function AttributeDialog({
  categoryId,
  attribute,
  onClose,
}: {
  categoryId: string;
  /** undefined: a new one. */
  attribute: AdminAttribute | undefined;
  onClose: () => void;
}) {
  const { attributes: texts, attributeTypes, forms } = useMessages();
  const locale = useLocale();
  const { change, isPending } = useChange();
  const [draft, setDraft] = useState(() => toDraft(attribute));
  const [wrong, setWrong] = useState(NOTHING_WRONG);
  const [usage, setUsage] = useState<AttributeUsage | null>(null);
  const set = (changes: Partial<AttributeDraft>) => {
    setDraft((before) => ({ ...before, ...changes }));
    // The warning was about something else.
    setUsage(null);
  };

  const save = () => {
    const input = toBody(draft);
    const body = attribute
      ? UpdateAttributeBodySchema.safeParse(input)
      : CreateAttributeBodySchema.safeParse({ ...input, key: draft.key, type: draft.type });
    // For a new one the schema has checked this too.
    const issues = body.success
      ? attributeIssues(draft.type, input)
      : body.error.issues.map(({ path }) => ({ path }));
    setWrong(wrongFields(issues));
    if (!body.success || issues.length > 0) return;
    change(
      () =>
        attribute
          ? postJson(`/api/attributes/${attribute.id}/update`, {
              ...body.data,
              ...(usage ? { acknowledged: true } : {}),
            })
          : postJson(`/api/categories/${categoryId}/attributes`, body.data),
      {
        done: formatMessage(forms.saved, { name: draft.labels.so }),
        onDone: onClose,
        onError: ({ code, details }) => {
          if (code === 'ATTRIBUTE_IN_USE') {
            setUsage(details as AttributeUsage);
            return true;
          }
          setWrong(wrongFieldsOf(details));
          return false;
        },
      },
    );
  };

  const numberRules: readonly (keyof typeof texts)[] = NUMBER_RULES[draft.type];
  return (
    <Dialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
    >
      <DialogContent
        closeLabel={forms.cancel}
        className="max-w-4xl"
        aria-describedby={undefined}
        // A click beside the dialog must not lose what was typed.
        onInteractOutside={(event) => {
          event.preventDefault();
        }}
      >
        <DialogTitle className="pe-8 text-lg font-semibold">
          {attribute
            ? formatMessage(texts.editTitle, { name: nameIn(attribute.labels, locale) })
            : texts.newTitle}
        </DialogTitle>
        <form
          noValidate
          className="mt-4 space-y-5"
          onSubmit={(event) => {
            event.preventDefault();
            save();
          }}
        >
          <NamesFields
            value={draft.labels}
            onChange={(labels) => {
              set({ labels });
            }}
            onBlur={() => {
              if (draft.key === '') {
                set({ key: toSlug(draft.labels.en || draft.labels.so, '_') });
              }
            }}
            wrong={wrong}
            path="labels"
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label={texts.key}
              hint={texts.keyHint}
              isWrong={wrong.has('key')}
              disabled={attribute !== undefined}
              value={draft.key}
              onChange={(event) => {
                set({ key: event.target.value });
              }}
            />
            <Field label={texts.type} hint={texts.typeHint}>
              {(control) => (
                <Select
                  {...control}
                  disabled={attribute !== undefined}
                  value={draft.type}
                  onChange={(event) => {
                    set({ type: event.target.value as AttributeType });
                  }}
                >
                  {ATTRIBUTE_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {attributeTypes[type]}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            {numberRules.map((rule) => (
              <TextField
                key={rule}
                label={texts[rule]}
                inputMode="decimal"
                isWrong={wrong.has(`validation.${rule}`)}
                value={draft.rules[rule] ?? ''}
                onChange={(event) => {
                  set({ rules: { ...draft.rules, [rule]: event.target.value } });
                }}
              />
            ))}
            {draft.type !== 'bool' && draft.type !== 'text' && (
              <TextField
                label={texts.unit}
                hint={texts.unitHint}
                isWrong={wrong.has('unit')}
                value={draft.unit}
                onChange={(event) => {
                  set({ unit: event.target.value });
                }}
              />
            )}
          </div>
          <div className="flex flex-wrap gap-6">
            <CheckField
              label={texts.required}
              checked={draft.required}
              onChange={(event) => {
                set({ required: event.target.checked });
              }}
            />
            <CheckField
              label={texts.filterable}
              checked={draft.filterable}
              onChange={(event) => {
                set({ filterable: event.target.checked });
              }}
            />
            {draft.type === 'bool' && (
              <CheckField
                label={texts.mustBe}
                checked={draft.mustBe}
                onChange={(event) => {
                  set({ mustBe: event.target.checked });
                }}
              />
            )}
          </div>
          {hasOptions(draft.type) && (
            <OptionsEditor
              options={draft.options}
              wrong={wrong}
              onChange={(options) => {
                set({ options });
              }}
            />
          )}
          <FieldPreview draft={draft} body={toBody(draft)} />
          {usage && <UsageWarning usage={usage} />}
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">{forms.cancel}</Button>
            </DialogClose>
            <Button type="submit" variant={usage ? 'destructive' : 'default'} disabled={isPending}>
              {usage ? texts.saveAnyway : forms.save}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function OptionsEditor({
  options,
  wrong,
  onChange,
}: {
  options: DraftOption[];
  wrong: Wrong;
  onChange: (options: DraftOption[]) => void;
}) {
  const { attributes: texts, forms, languages } = useMessages();
  const isWrong = [...wrong].some((path) => path.startsWith('options'));
  const update = (index: number, changes: Partial<DraftOption>) => {
    onChange(options.map((option, i) => (i === index ? { ...option, ...changes } : option)));
  };
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">{texts.options}</legend>
      <p className={isWrong ? 'text-xs text-destructive' : 'text-xs text-muted-foreground'}>
        {isWrong && `${forms.check} `}
        {texts.optionsHint}
      </p>
      <ol className="space-y-2">
        {options.map((option, position) => {
          const index = position + 1;
          return (
            <li
              key={option.id}
              className="grid grid-cols-3 items-center gap-2 md:grid-cols-[repeat(4,minmax(0,1fr))_auto]"
            >
              {LANGUAGES.map((language) => (
                <Input
                  key={language}
                  lang={language}
                  dir={language === 'ar' ? 'rtl' : 'ltr'}
                  placeholder={languages[language]}
                  aria-label={formatMessage(texts.optionLabel, {
                    index,
                    language: languages[language],
                  })}
                  aria-invalid={wrong.has(`options.${String(position)}.labels.${language}`)}
                  value={option.labels[language]}
                  onChange={(event) => {
                    update(position, {
                      labels: { ...option.labels, [language]: event.target.value },
                    });
                  }}
                  onBlur={() => {
                    if (option.value === '') {
                      update(position, {
                        value: toSlug(option.labels.en || option.labels.so, '_'),
                      });
                    }
                  }}
                />
              ))}
              <Input
                placeholder={texts.key}
                aria-label={formatMessage(texts.optionValue, { index })}
                aria-invalid={wrong.has(`options.${String(position)}.value`)}
                disabled={option.isStored}
                value={option.value}
                onChange={(event) => {
                  update(position, { value: event.target.value });
                }}
              />
              <span className="flex">
                <MoveButtons
                  name={formatMessage(texts.option, { index })}
                  index={position}
                  count={options.length}
                  onMove={(to) => {
                    onChange(moved(options, position, to));
                  }}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-8"
                  aria-label={formatMessage(texts.removeOption, { index })}
                  onClick={() => {
                    onChange(options.filter((_, i) => i !== position));
                  }}
                >
                  <XIcon aria-hidden />
                </Button>
              </span>
            </li>
          );
        })}
      </ol>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => {
          const id = Math.max(-1, ...options.map((option) => option.id)) + 1;
          onChange([...options, { id, value: '', labels: NO_NAMES, isStored: false }]);
        }}
      >
        <PlusIcon aria-hidden />
        {texts.addOption}
      </Button>
    </fieldset>
  );
}
