import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

import type { ComponentProps } from 'react';

/** Six digits, from an SMS or an authenticator app. */
export function CodeInput({ label, id, ...props }: ComponentProps<'input'> & { label: string }) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        name="code"
        required
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]{6}"
        maxLength={6}
        className="text-center font-mono text-xl tracking-[0.4em]"
        {...props}
      />
    </div>
  );
}
