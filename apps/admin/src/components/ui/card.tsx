import { cn } from '@/lib/utils';

import type { ComponentProps } from 'react';

export function Card({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="card"
      className={cn('rounded-lg border bg-card p-5 text-card-foreground', className)}
      {...props}
    />
  );
}
