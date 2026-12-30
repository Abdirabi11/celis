'use client';

import Form from 'next/form';
import Link from 'next/link';
import { useId } from 'react';

import { CASE_SOURCES } from '@celis/contracts';
import { formatMessage } from '@celis/i18n/admin';

import { useMessages } from '@/components/messages';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import type { Option } from '@/server/reference';

/** Minutes, with how they are written. */
const AGES = [
  ['15', '15 min'],
  ['30', '30 min'],
  ['60', '1 h'],
  ['240', '4 h'],
  ['1440', '24 h'],
] as const;
const PRIORITIES = ['30', '50', '70', '90'];

/** A plain form: the filters are in the address and can be shared. */
export function QueueFilters({
  values,
  cities,
  categories,
}: {
  values: Record<string, string>;
  cities: Option[];
  categories: Option[];
}) {
  const { queue, sources } = useMessages();
  const fields: { name: string; label: string; options: readonly (readonly [string, string])[] }[] =
    [
      { name: 'city', label: queue.city, options: cities.map(({ id, name }) => [id, name]) },
      {
        name: 'category',
        label: queue.category,
        options: categories.map(({ id, name }) => [id, name]),
      },
      {
        name: 'source',
        label: queue.source,
        options: CASE_SOURCES.map((source) => [source, sources[source]]),
      },
      {
        name: 'minAgeMinutes',
        label: queue.age,
        options: AGES.map(([value, age]) => [value, formatMessage(queue.longerThan, { age })]),
      },
      {
        name: 'minPriority',
        label: queue.priority,
        options: PRIORITIES.map((value) => [value, formatMessage(queue.atLeast, { value })]),
      },
    ];
  return (
    <Form
      action="/queue"
      aria-label={queue.filters}
      className="mb-4 grid items-end gap-3 sm:grid-cols-3 xl:grid-cols-[repeat(5,minmax(0,1fr))_auto]"
    >
      {fields.map(({ name, label, options }) => (
        <FilterField
          key={name}
          name={name}
          label={label}
          any={queue.any}
          value={values[name] ?? ''}
          options={options}
        />
      ))}
      <div className="flex gap-2">
        <Button type="submit" variant="outline">
          {queue.apply}
        </Button>
        {Object.keys(values).length > 0 && (
          <Button asChild variant="ghost">
            <Link href="/queue">{queue.reset}</Link>
          </Button>
        )}
      </div>
    </Form>
  );
}

export function FilterField({
  name,
  label,
  any,
  value,
  options,
}: {
  name: string;
  label: string;
  any: string;
  value: string;
  options: readonly (readonly [string, string])[];
}) {
  const id = useId();
  return (
    <div className="space-y-1">
      <Label htmlFor={id}>{label}</Label>
      <Select id={id} name={name} defaultValue={value}>
        <option value="">{any}</option>
        {options.map(([option, text]) => (
          <option key={option} value={option}>
            {text}
          </option>
        ))}
      </Select>
    </div>
  );
}
