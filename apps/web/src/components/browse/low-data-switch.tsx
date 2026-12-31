'use client';

import { useSyncExternalStore } from 'react';

import { LOW_DATA_COOKIE, setPreference } from '@/lib/preferences';

const CHANGE = 'celis:low-data';
const subscribe = (notify: () => void) => {
  window.addEventListener(CHANGE, notify);
  return () => {
    window.removeEventListener(CHANGE, notify);
  };
};
const isOn = () => document.documentElement.dataset.lowData !== undefined;

/** Photos only when tapped. The state is on <html>, where a script in <head> puts it. */
export function LowDataSwitch({ label, hint }: { label: string; hint: string }) {
  const checked = useSyncExternalStore(subscribe, isOn, () => false);
  return (
    <label className="inline-flex min-h-tap cursor-pointer items-center gap-2 text-sm" title={hint}>
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        onChange={({ target }) => {
          setPreference(LOW_DATA_COOKIE, target.checked ? '1' : '');
          document.documentElement.toggleAttribute('data-low-data', target.checked);
          window.dispatchEvent(new Event(CHANGE));
        }}
        className="size-5 accent-primary"
      />
      {label}
    </label>
  );
}
