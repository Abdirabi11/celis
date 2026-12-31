'use client';

import { useRouter } from 'next/navigation';
import { useTransition } from 'react';

import { Button, inputClass } from '@/components/ui';
import { CITY_COOKIE, setPreference } from '@/lib/preferences';

/** The city of the home page. Remembered; without scripts it is only in the address. */
export function CitySelect({
  path,
  city,
  cities,
  label,
  submit,
}: {
  path: string;
  city: string;
  cities: { slug: string; name: string }[];
  label: string;
  submit: string;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  return (
    <form action={path} className="flex items-center gap-2">
      <select
        name="city"
        aria-label={label}
        aria-busy={isPending}
        defaultValue={city}
        onChange={({ target }) => {
          setPreference(CITY_COOKIE, target.value);
          startTransition(() => {
            router.replace(path);
            router.refresh();
          });
        }}
        className={`${inputClass} font-semibold aria-busy:opacity-60`}
      >
        {cities.map(({ slug, name }) => (
          <option key={slug} value={slug}>
            {name}
          </option>
        ))}
      </select>
      <noscript>
        <Button type="submit">{submit}</Button>
      </noscript>
    </form>
  );
}
