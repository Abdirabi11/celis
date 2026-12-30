import { cn } from '@/lib/utils';

import type { ComponentProps } from 'react';

export function Skeleton({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="skeleton"
      className={cn('rounded-md bg-accent motion-safe:animate-pulse', className)}
      {...props}
    />
  );
}
