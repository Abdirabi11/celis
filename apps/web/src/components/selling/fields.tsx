'use client';

import { useId } from 'react';

import type { Field } from '@celis/selling/form';

import { FormError, inputClass } from '@/components/ui';
import { cn } from '@/lib/cn';

import { useProblem } from './context';

import type { ComponentProps, ReactNode } from 'react';

interface FieldProps {
  field: Field;
  label: ReactNode;
  hint?: ReactNode;
}

/** What an input needs so that its label, hint and error are read out. */
function useField({ field }: Pick<FieldProps, 'field'>) {
  const id = useId();
  const problem = useProblem(field);
  return {
    problem,
    errorId: `${id}-error`,
    hintId: `${id}-hint`,
    input: {
      id,
      'aria-invalid': problem !== null,
      'aria-describedby': `${id}-hint ${id}-error`,
    },
  };
}

function Hint({ id, children }: { id: string; children: ReactNode }) {
  return (
    <div id={id} className="text-sm text-ink-muted">
      {children}
    </div>
  );
}

export function TextField({
  field,
  label,
  hint,
  unit,
  onText,
  className,
  ...props
}: FieldProps & { unit?: string | null; onText: (text: string) => void } & Omit<
    ComponentProps<'input'>,
    'onChange'
  >) {
  const { input, problem, errorId, hintId } = useField({ field });
  return (
    <div className="space-y-1">
      <label htmlFor={input.id} className="font-medium">
        {label}
      </label>
      <div className="flex items-center gap-2">
        <input
          {...props}
          {...input}
          className={cn(inputClass, className)}
          onChange={({ target }) => {
            onText(target.value);
          }}
        />
        {unit && <span className="text-ink-muted">{unit}</span>}
      </div>
      <Hint id={hintId}>{hint}</Hint>
      <FormError id={errorId} text={problem} />
    </div>
  );
}

export function TextArea({
  field,
  label,
  hint,
  onText,
  ...props
}: FieldProps & { onText: (text: string) => void } & Omit<ComponentProps<'textarea'>, 'onChange'>) {
  const { input, problem, errorId, hintId } = useField({ field });
  return (
    <div className="space-y-1">
      <label htmlFor={input.id} className="font-medium">
        {label}
      </label>
      <textarea
        {...props}
        {...input}
        className="w-full rounded-md border border-line-strong bg-surface p-3 text-base aria-invalid:border-danger"
        onChange={({ target }) => {
          onText(target.value);
        }}
      />
      <Hint id={hintId}>{hint}</Hint>
      <FormError id={errorId} text={problem} />
    </div>
  );
}

export interface Choice {
  value: string;
  label: string;
}

export function SelectField({
  field,
  label,
  hint,
  value,
  empty,
  choices,
  onValue,
}: FieldProps & {
  value: string;
  /** Text for "nothing chosen". */
  empty: string;
  choices: Choice[];
  onValue: (value: string) => void;
}) {
  const { input, problem, errorId, hintId } = useField({ field });
  return (
    <div className="space-y-1">
      <label htmlFor={input.id} className="font-medium">
        {label}
      </label>
      <select
        {...input}
        value={value}
        className={inputClass}
        onChange={({ target }) => {
          onValue(target.value);
        }}
      >
        <option value="">{empty}</option>
        {choices.map((choice) => (
          <option key={choice.value} value={choice.value}>
            {choice.label}
          </option>
        ))}
      </select>
      <Hint id={hintId}>{hint}</Hint>
      <FormError id={errorId} text={problem} />
    </div>
  );
}

/** One of a few, or several of them: all are visible, and each is large enough for a thumb. */
export function ChoiceField({
  field,
  label,
  hint,
  type,
  chosen,
  choices,
  onToggle,
}: FieldProps & {
  type: 'radio' | 'checkbox';
  chosen: readonly string[];
  choices: Choice[];
  onToggle: (value: string, isOn: boolean) => void;
}) {
  const { input, problem, errorId, hintId } = useField({ field });
  return (
    <fieldset
      aria-describedby={input['aria-describedby']}
      data-invalid={problem === null ? undefined : ''}
      tabIndex={-1}
      className="space-y-2"
    >
      <legend className="font-medium">{label}</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {choices.map((choice) => (
          <label
            key={choice.value}
            className="flex min-h-12 items-center gap-3 rounded-md border border-line-strong bg-surface px-3 has-checked:border-primary has-checked:bg-primary-soft"
          >
            <input
              type={type}
              name={input.id}
              value={choice.value}
              checked={chosen.includes(choice.value)}
              className="size-5 shrink-0 accent-primary"
              onChange={({ target }) => {
                onToggle(choice.value, target.checked);
              }}
            />
            {choice.label}
          </label>
        ))}
      </div>
      <Hint id={hintId}>{hint}</Hint>
      <FormError id={errorId} text={problem} />
    </fieldset>
  );
}

export function CheckField({
  label,
  checked,
  onChecked,
}: {
  label: string;
  checked: boolean;
  onChecked: (isChecked: boolean) => void;
}) {
  return (
    <label className="flex min-h-tap items-center gap-3">
      <input
        type="checkbox"
        className="size-6 shrink-0 accent-primary"
        checked={checked}
        onChange={({ target }) => {
          onChecked(target.checked);
        }}
      />
      {label}
    </label>
  );
}
