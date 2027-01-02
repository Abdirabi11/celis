import { XIcon } from 'lucide-react';
import { getLocale, getTranslations } from 'next-intl/server';

import type { AttributeSchema, SearchFacets } from '@celis/contracts';
import { categoryPath, filterableAttributes } from '@celis/contracts/catalog';

import { inputClass } from '@/components/ui';
import { CONDITIONS, SORTS } from '@/lib/search-url';
import type { SearchFilters } from '@/lib/search-url';
import type { Catalog } from '@/server/catalog';

import type { ReactNode } from 'react';

/** Free values, such as a battery's health, can be many. */
const MAX_CHOICES = 24;

type Counts = readonly { value: string; count: number }[] | undefined;
interface Choice {
  value: string;
  label: string;
}

/** Everything that can be chosen, with the number of results it would give. */
export async function FilterFields({
  formId,
  filters,
  catalog,
  facets,
}: {
  formId: string;
  filters: SearchFilters;
  catalog: Catalog;
  facets: SearchFacets | null;
}) {
  const locale = await getLocale();
  const t = await getTranslations();
  const numbers = new Intl.NumberFormat(locale, { numberingSystem: 'latn' });
  const city = catalog.cities.find(({ slug }) => slug === filters.city);
  const category = categoryPath(catalog.categories, filters.category).at(-1);

  /** "Hodan (12)" */
  const withCount = (name: string, counts: Counts, id: string) => {
    const count = counts?.find(({ value }) => value === id)?.count;
    return count === undefined ? name : `${name} (${numbers.format(count)})`;
  };
  const choicesOf = (attribute: AttributeSchema): Choice[] => {
    // Options have it in their label already.
    const unit = attribute.unit ? ` ${attribute.unit}` : '';
    switch (attribute.type) {
      case 'enum':
      case 'multi_enum':
        return attribute.options.map(({ value, label }) => ({ value, label }));
      case 'bool':
        return [
          { value: 'true', label: t('search.yes') },
          { value: 'false', label: t('search.no') },
        ];
      default: {
        // No list of its own: what the results have.
        const found = facets?.attributes[attribute.key]?.map(({ value }) => value) ?? [];
        return [
          ...new Set([...(filters.attrs[attribute.key] ?? []), ...found.slice(0, MAX_CHOICES)]),
        ]
          .sort((a, b) => a.localeCompare(b, locale, { numeric: true }))
          .map((value) => ({ value, label: `${value}${unit}` }));
      }
    }
  };

  return (
    <div className="space-y-5 pb-5">
      <div className="flex items-center justify-between md:hidden">
        <h2 className="text-lg font-semibold">{t('search.filters')}</h2>
        <button
          type="button"
          popoverTarget={formId}
          popoverTargetAction="hide"
          aria-label={t('search.close')}
          className="-me-3 flex size-11 items-center justify-center"
        >
          <XIcon aria-hidden className="size-5" />
        </button>
      </div>
      <input type="hidden" name="q" value={filters.q} />
      <input type="hidden" name="category" value={filters.category ?? ''} />

      <Field label={t('search.sort')}>
        <Select name="sort" value={filters.sort ?? ''}>
          {/* What the API does without a choice. */}
          <option value="">{t(`sorts.${filters.q === '' ? 'newest' : 'relevance'}`)}</option>
          {SORTS.filter(
            (sort) => sort !== 'relevance' && (sort !== 'newest' || filters.q !== ''),
          ).map((sort) => (
            <option key={sort} value={sort}>
              {t(`sorts.${sort}`)}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={t('search.city')}>
        <Select name="city" value={filters.city ?? ''}>
          <option value="">{t('search.allCities')}</option>
          {catalog.cities.map(({ id, slug, name }) => (
            <option key={id} value={slug}>
              {withCount(name, facets?.cities, id)}
            </option>
          ))}
        </Select>
      </Field>
      {city && (
        <Field label={t('search.district')}>
          <Select name="district" value={filters.district ?? ''}>
            <option value="">{t('search.allDistricts')}</option>
            {city.districts.map(({ id, slug, name }) => (
              <option key={id} value={slug}>
                {withCount(name, facets?.districts, id)}
              </option>
            ))}
          </Select>
        </Field>
      )}
      <fieldset>
        <legend className="mb-1 text-sm font-semibold">{t('search.price')}</legend>
        <div className="flex gap-2">
          {(['min', 'max'] as const).map((side) => {
            const chosen = side === 'min' ? filters.priceMin : filters.priceMax;
            const found = facets?.price?.[side];
            const label = t(side === 'min' ? 'search.priceMin' : 'search.priceMax');
            return (
              <input
                key={side}
                type="number"
                name={`price_${side}`}
                min={0}
                max={100_000}
                step="any"
                inputMode="decimal"
                aria-label={label}
                placeholder={found === undefined ? label : String(found / 100)}
                defaultValue={chosen === null ? '' : chosen / 100}
                className={inputClass}
              />
            );
          })}
        </div>
      </fieldset>
      <Checkboxes
        legend={t('search.condition')}
        name="condition"
        chosen={filters.conditions}
        choices={CONDITIONS.map((value) => ({ value, label: t(`conditions.${value}`) }))}
        counts={facets?.conditions}
        format={numbers}
      />
      {filterableAttributes(category).map((attribute) => (
        <Checkboxes
          key={attribute.key}
          legend={attribute.label}
          name={`attrs[${attribute.key}]`}
          chosen={filters.attrs[attribute.key] ?? []}
          choices={choicesOf(attribute)}
          counts={facets ? (facets.attributes[attribute.key] ?? []) : undefined}
          format={numbers}
        />
      ))}
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block text-sm font-semibold">
      {label}
      {children}
    </label>
  );
}

function Select({ name, value, children }: { name: string; value: string; children: ReactNode }) {
  return (
    // data-value: FilterForm goes back to it.
    <select
      name={name}
      defaultValue={value}
      data-value={value}
      className={`${inputClass} mt-1 font-normal`}
    >
      {children}
    </select>
  );
}

/** Choices without results are left out, unless they are chosen. */
function Checkboxes({
  legend,
  name,
  chosen,
  choices,
  counts,
  format,
}: {
  legend: string;
  name: string;
  chosen: readonly string[];
  choices: Choice[];
  /** undefined: unknown, so everything is offered. */
  counts: Counts;
  format: Intl.NumberFormat;
}) {
  const countOf = (value: string) => counts?.find((entry) => entry.value === value)?.count ?? 0;
  const offered = choices.filter(
    ({ value }) => !counts || countOf(value) > 0 || chosen.includes(value),
  );
  if (offered.length === 0) return null;
  return (
    <fieldset>
      <legend className="text-sm font-semibold">{legend}</legend>
      {offered.map(({ value, label }) => (
        <label key={value} className="flex min-h-tap items-center gap-3">
          <input
            type="checkbox"
            name={name}
            value={value}
            defaultChecked={chosen.includes(value)}
            className="size-5 accent-primary"
          />
          {label}
          {counts && (
            <span className="ms-auto text-sm text-ink-muted">{format.format(countOf(value))}</span>
          )}
        </label>
      ))}
    </fieldset>
  );
}
