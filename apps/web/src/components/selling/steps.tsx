'use client';

import { ArrowLeftIcon, CheckIcon, ChevronRightIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import type { AttributeSchema } from '@celis/contracts';
import { containsContactInfo } from '@celis/contracts/contact-info';
import { LISTING_CONDITIONS, LISTING_RULES } from '@celis/contracts/listings';
import type { SellCategory } from '@celis/selling/catalog';
import type { SellForm } from '@celis/selling/form';

import { CategoryIcon } from '@/components/browse/category-icon';
import { FormError } from '@/components/ui';
import { cn } from '@/lib/cn';

import { useProblem, useSelling } from './context';
import { CheckField, ChoiceField, SelectField, TextArea, TextField } from './fields';

/** Changes some fields of the form. */
function useChange() {
  const { dispatch } = useSelling();
  return (change: Partial<SellForm>) => {
    dispatch({ type: 'changed', change });
  };
}

export function Warning({ children }: { children: string }) {
  return (
    <p role="note" className="rounded-md bg-warning-soft p-3 text-sm text-warning-soft-text">
      {children}
    </p>
  );
}

/** Pictures first (blueprint §1.5): one tap for the kind of thing, one for what it is. */
export function CategoryStep({ onChosen }: { onChosen: () => void }) {
  const t = useTranslations('sell');
  const { state, catalog, dispatch } = useSelling();
  const problem = useProblem('category');
  const chosen = catalog.pathTo(state.form.categoryId);
  const [openId, setOpenId] = useState(chosen.length > 1 ? (chosen.at(-2)?.id ?? null) : null);
  const open = openId === null ? null : catalog.pathTo(openId).at(-1);
  const choose = (category: SellCategory) => {
    if (category.children.length > 0) {
      setOpenId(category.id);
      return;
    }
    dispatch({ type: 'categoryChosen', id: category.id });
    onChosen();
  };
  return (
    <div className="space-y-4">
      {state.mode === 'edit' && <Warning>{t('categoryWarning')}</Warning>}
      <p className="text-ink-muted">
        {chosen.length === 0
          ? t('chooseCategory')
          : t('chosenCategory', { name: chosen.map(({ name }) => name).join(' › ') })}
      </p>
      {open && (
        <button
          type="button"
          className="inline-flex min-h-tap items-center gap-2 text-primary"
          onClick={() => {
            setOpenId(catalog.pathTo(open.id).at(-2)?.id ?? null);
          }}
        >
          <ArrowLeftIcon aria-hidden className="size-5 rtl:-scale-x-100" />
          {t('allCategories')}
        </button>
      )}
      <ul className={cn('grid gap-2', !open && 'grid-cols-2 sm:grid-cols-3')}>
        {(open?.children ?? catalog.categories).map((category) => {
          const isChosen = chosen.some(({ id }) => id === category.id);
          return (
            <li key={category.id}>
              <button
                type="button"
                aria-pressed={isChosen}
                data-invalid={problem === null ? undefined : ''}
                onClick={() => {
                  choose(category);
                }}
                className={cn(
                  'flex w-full items-center gap-3 rounded-lg border bg-surface p-3 font-medium aria-pressed:border-primary aria-pressed:bg-primary-soft',
                  open
                    ? 'min-h-14 text-start'
                    : 'h-full min-h-24 flex-col justify-center text-center',
                )}
              >
                <CategoryIcon name={category.icon} className="size-7 shrink-0 text-primary" />
                {category.name}
                {open && isChosen && <CheckIcon aria-hidden className="ms-auto size-5" />}
                {open && !isChosen && category.children.length > 0 && (
                  <ChevronRightIcon aria-hidden className="ms-auto size-5 rtl:-scale-x-100" />
                )}
              </button>
            </li>
          );
        })}
      </ul>
      <FormError text={problem} />
    </div>
  );
}

export function DetailsStep() {
  const t = useTranslations('sell');
  const { state, catalog } = useSelling();
  const change = useChange();
  const { form } = state;
  const { titleMin, titleMax, descriptionMin, descriptionMax } = LISTING_RULES;
  return (
    <div className="space-y-5">
      <TextField
        field="title"
        label={t('titleLabel')}
        hint={t('titleHint', { min: titleMin, max: titleMax })}
        value={form.title}
        dir="auto"
        maxLength={titleMax * 2}
        onText={(title) => {
          change({ title });
        }}
      />
      {catalog.category(form.categoryId)?.attributes.map((attribute) => (
        <AttributeField key={attribute.key} attribute={attribute} />
      ))}
      <TextArea
        field="description"
        label={t('description')}
        hint={t('descriptionHint', { min: descriptionMin })}
        value={form.description}
        dir="auto"
        rows={5}
        maxLength={descriptionMax}
        onText={(description) => {
          change({ description });
        }}
      />
      {containsContactInfo(form.description) && <Warning>{t('contactRemoved')}</Warning>}
    </div>
  );
}

/** One field of the category, drawn from its schema. */
function AttributeField({ attribute }: { attribute: AttributeSchema }) {
  const t = useTranslations('sell');
  const { state, dispatch } = useSelling();
  const { key, type, unit, required } = attribute;
  const field = `attributes.${key}` as const;
  const value = state.form.attributes[key];
  const label = required ? attribute.label : `${attribute.label} ${t('optional')}`;
  const set = (next: string | string[] | boolean | undefined) => {
    dispatch({ type: 'attributeChanged', key, value: next });
  };
  switch (type) {
    case 'enum':
      return (
        <SelectField
          field={field}
          label={label}
          value={typeof value === 'string' ? value : ''}
          empty={t('notChosen')}
          choices={attribute.options}
          onValue={(next) => {
            set(next === '' ? undefined : next);
          }}
        />
      );
    case 'multi_enum': {
      const chosen = Array.isArray(value) ? value : [];
      return (
        <ChoiceField
          field={field}
          label={label}
          type="checkbox"
          chosen={chosen}
          choices={attribute.options}
          onToggle={(option, isOn) => {
            set(isOn ? [...chosen, option] : chosen.filter((one) => one !== option));
          }}
        />
      );
    }
    case 'bool':
      return (
        <SelectField
          field={field}
          label={label}
          value={typeof value === 'boolean' ? String(value) : ''}
          empty={t('notChosen')}
          choices={[
            { value: 'true', label: t('yes') },
            { value: 'false', label: t('no') },
          ]}
          onValue={(next) => {
            set(next === '' ? undefined : next === 'true');
          }}
        />
      );
    case 'int':
    case 'decimal':
    case 'text':
      return (
        <TextField
          field={field}
          label={label}
          unit={unit}
          value={typeof value === 'string' ? value : ''}
          dir="auto"
          inputMode={type === 'text' ? 'text' : type === 'int' ? 'numeric' : 'decimal'}
          onText={set}
        />
      );
  }
}

export function PriceStep() {
  const t = useTranslations('sell');
  const conditions = useTranslations('conditions');
  const { form } = useSelling().state;
  const change = useChange();
  return (
    <div className="space-y-5">
      {!form.isFree && (
        <TextField
          field="price"
          label={t('price')}
          value={form.price}
          unit="$"
          inputMode="decimal"
          autoComplete="off"
          dir="ltr"
          onText={(price) => {
            change({ price });
          }}
        />
      )}
      <div>
        <CheckField
          label={t('free')}
          checked={form.isFree}
          onChecked={(isFree) => {
            change({ isFree });
          }}
        />
        {!form.isFree && (
          <CheckField
            label={t('negotiable')}
            checked={form.isNegotiable}
            onChecked={(isNegotiable) => {
              change({ isNegotiable });
            }}
          />
        )}
      </div>
      <ChoiceField
        field="condition"
        label={t('condition')}
        type="radio"
        chosen={[form.condition]}
        choices={LISTING_CONDITIONS.map((value) => ({ value, label: conditions(value) }))}
        onToggle={(value) => {
          change({ condition: LISTING_CONDITIONS.find((one) => one === value) ?? '' });
        }}
      />
    </div>
  );
}

export function LocationStep() {
  const t = useTranslations('sell');
  const { state, catalog } = useSelling();
  const { form } = state;
  const change = useChange();
  const districts = catalog.cities.find(({ id }) => id === form.cityId)?.districts ?? [];
  const toChoice = ({ id, name }: { id: string; name: string }) => ({ value: id, label: name });
  return (
    <div className="space-y-5">
      <SelectField
        field="city"
        label={t('city')}
        value={form.cityId}
        empty={t('notChosen')}
        choices={catalog.cities.map(toChoice)}
        onValue={(cityId) => {
          change({ cityId, districtId: '' });
        }}
      />
      {districts.length > 0 && (
        <SelectField
          field="district"
          label={`${t('district')} ${t('optional')}`}
          value={form.districtId}
          empty={t('notChosen')}
          choices={districts.map(toChoice)}
          onValue={(districtId) => {
            change({ districtId });
          }}
        />
      )}
      <CheckField
        label={t('showLandmark')}
        checked={form.showsLandmark}
        onChecked={(showsLandmark) => {
          change({ showsLandmark });
        }}
      />
      {form.showsLandmark && (
        <TextField
          field="landmark"
          label={t('landmark')}
          hint={t('landmarkHint')}
          value={form.landmark}
          dir="auto"
          maxLength={LISTING_RULES.landmarkMax}
          onText={(landmark) => {
            change({ landmark });
          }}
        />
      )}
    </div>
  );
}

export function ContactStep() {
  const t = useTranslations('sell');
  const { form } = useSelling().state;
  const change = useChange();
  return (
    <ChoiceField
      field="contact"
      label={t('contactText')}
      hint={t('contactHint')}
      type="checkbox"
      chosen={(['call', 'whatsapp'] as const).filter((way) => form[way])}
      choices={[
        { value: 'call', label: t('call') },
        { value: 'whatsapp', label: t('whatsapp') },
      ]}
      onToggle={(way, isOn) => {
        change(way === 'call' ? { call: isOn } : { whatsapp: isOn });
      }}
    />
  );
}
