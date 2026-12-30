'use client';

import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';

import { Button, FormError, inputClass } from '@/components/ui';
import { postJson } from '@/lib/post';
import { useSubmit } from '@/lib/use-submit';

export function ProfileForm({
  displayName,
  cityId,
  cities,
}: {
  displayName: string | null;
  cityId: string | null;
  cities: { id: string; name: string }[];
}) {
  const t = useTranslations('profile');
  const common = useTranslations('common');
  const id = useId();
  const { submit, isPending, error } = useSubmit();
  const [name, setName] = useState(displayName ?? '');
  const [city, setCity] = useState(cityId ?? '');
  const [isSaved, setIsSaved] = useState(false);
  return (
    <form
      noValidate
      className="space-y-5"
      onSubmit={(event) => {
        event.preventDefault();
        setIsSaved(false);
        submit(async () => {
          await postJson('/api/account/profile', {
            // Somebody without a name may save only the city.
            ...(name === '' && displayName === null ? {} : { displayName: name }),
            defaultCityId: city === '' ? null : city,
          });
          setIsSaved(true);
        });
      }}
    >
      <div className="space-y-1">
        <label htmlFor={`${id}-name`} className="font-medium">
          {t('name')}
        </label>
        <input
          id={`${id}-name`}
          autoComplete="nickname"
          maxLength={40}
          className={inputClass}
          aria-invalid={error !== null}
          aria-describedby={`${id}-hint ${id}-error`}
          value={name}
          onChange={(event) => {
            setName(event.target.value);
          }}
        />
        <p id={`${id}-hint`} className="text-sm text-ink-muted">
          {t('nameHint')}
        </p>
      </div>
      <div className="space-y-1">
        <label htmlFor={`${id}-city`} className="font-medium">
          {t('city')}
        </label>
        <select
          id={`${id}-city`}
          className={inputClass}
          value={city}
          onChange={(event) => {
            setCity(event.target.value);
          }}
        >
          <option value="">{t('noCity')}</option>
          {cities.map((option) => (
            <option key={option.id} value={option.id}>
              {option.name}
            </option>
          ))}
        </select>
      </div>
      <FormError id={`${id}-error`} text={error} />
      <div className="flex items-center gap-4">
        <Button type="submit" disabled={isPending}>
          {common('save')}
        </Button>
        <p role="status" className="font-medium text-success">
          {isSaved && t('saved')}
        </p>
      </div>
    </form>
  );
}
