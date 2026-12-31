'use client';

import { useLocale, useTranslations } from 'next-intl';

import type { AttributeSchema } from '@celis/contracts';

import { Button, FormError } from '@/components/ui';
import { parsePrice } from '@/lib/selling/form';
import type { SellForm } from '@/lib/selling/form';
import type { Step } from '@/lib/selling/machine';
import { formatPrice } from '@/server/format';

import { useProblem, useSelling } from './context';
import { PhotoPicture } from './photo-picture';
import { Warning } from './steps';

import type { ReactNode } from 'react';

/** Everything once more, as buyers will see it. Each part can be changed. */
export function ReviewStep({ isLocked }: { isLocked: boolean }) {
  const t = useTranslations('sell');
  const all = useTranslations();
  const locale = useLocale();
  const { state, catalog } = useSelling();
  const { form, photos, saved, mode } = state;
  const path = catalog.pathTo(form.categoryId);
  const city = catalog.cities.find(({ id }) => id === form.cityId);
  const district = city?.districts.find(({ id }) => id === form.districtId);
  const price = form.isFree
    ? all('browse.free')
    : formatPrice(parsePrice(form.price) ?? 0, 'USD', locale);
  const attributes = (path.at(-1)?.attributes ?? []).flatMap((attribute) => {
    const text = valueText(attribute, form, { yes: t('yes'), no: t('no') });
    return text === '' ? [] : [{ key: attribute.key, label: attribute.label, text }];
  });
  const lines = (texts: (string | undefined | false)[]) => texts.filter(Boolean).join(' · ');
  return (
    <div className="space-y-4">
      <Part step="photos" isLocked={isLocked}>
        <ul className="flex gap-2 overflow-x-auto">
          {photos.map((photo, i) => (
            <li key={photo.id} className="size-20 shrink-0 overflow-hidden rounded-md">
              <PhotoPicture photo={photo} alt={t('photo', { number: i + 1 })} />
            </li>
          ))}
        </ul>
      </Part>
      <Part step="category" isLocked={isLocked}>
        <p>{path.map(({ name }) => name).join(' › ')}</p>
        {mode === 'edit' && saved?.categoryId !== form.categoryId && (
          <Warning>{t('categoryWarning')}</Warning>
        )}
      </Part>
      <Part step="details" isLocked={isLocked}>
        <p dir="auto" className="font-semibold break-words">
          {form.title}
        </p>
        <dl className="text-sm">
          {attributes.map(({ key, label, text }) => (
            <div key={key} className="flex gap-2">
              <dt className="text-ink-muted">{label}:</dt>
              <dd>
                <bdi>{text}</bdi>
              </dd>
            </div>
          ))}
        </dl>
        <p dir="auto" className="line-clamp-4 text-sm break-words whitespace-pre-line">
          {form.description}
        </p>
      </Part>
      <Part step="price" isLocked={isLocked}>
        <p>
          <bdi className="text-lg font-bold">{price}</bdi>
          {!form.isFree && form.isNegotiable && ` · ${t('negotiable')}`}
        </p>
        {form.condition !== '' && <p>{all(`conditions.${form.condition}`)}</p>}
      </Part>
      <Part step="location" isLocked={isLocked}>
        <p>{lines([district?.name, city?.name, form.showsLandmark && form.landmark.trim()])}</p>
      </Part>
      <Part step="contact" isLocked={isLocked}>
        <p>{lines([form.call && t('call'), form.whatsapp && t('whatsapp')])}</p>
      </Part>
      {mode === 'edit' && <p className="text-sm text-ink-muted">{t('editHint')}</p>}
    </div>
  );
}

function Part({
  step,
  isLocked,
  children,
}: {
  step: Exclude<Step, 'review'>;
  isLocked: boolean;
  children: ReactNode;
}) {
  const t = useTranslations('sell');
  const { dispatch } = useSelling();
  const problem = useProblem(step === 'details' ? 'title' : step === 'location' ? 'city' : step);
  const name = t(`steps.${step}`);
  return (
    <section aria-label={name} className="rounded-lg border bg-surface p-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-semibold">{name}</h2>
        {!isLocked && (
          <Button
            variant="link"
            aria-label={t('changeStep', { name })}
            onClick={() => {
              dispatch({ type: 'opened', step });
            }}
          >
            {t('change')}
          </Button>
        )}
      </div>
      <div className="space-y-2">{children}</div>
      <FormError text={problem} />
    </section>
  );
}

function valueText(
  attribute: AttributeSchema,
  form: SellForm,
  words: { yes: string; no: string },
): string {
  const value = form.attributes[attribute.key];
  if (value === undefined) return '';
  if (typeof value === 'boolean') return value ? words.yes : words.no;
  if ('options' in attribute) {
    const chosen = Array.isArray(value) ? value : [value];
    return attribute.options
      .filter((option) => chosen.includes(option.value))
      .map(({ label }) => label)
      .join(', ');
  }
  const text = String(value).trim();
  return text === '' ? '' : `${text}${attribute.unit ? ` ${attribute.unit}` : ''}`;
}
