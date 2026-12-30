import { cn } from '@/lib/cn';

import type { ComponentProps, ReactNode } from 'react';

const VARIANTS = {
  primary: 'bg-primary text-primary-text hover:bg-primary/90',
  outline: 'border bg-surface text-ink hover:bg-primary-soft',
  danger: 'bg-danger text-danger-text hover:bg-danger/90',
  link: 'text-primary underline underline-offset-4',
} as const;
type Variant = keyof typeof VARIANTS;

/** For buttons, and for links that look like one. */
export const buttonClass = (variant: Variant = 'primary', className?: string) =>
  cn(
    'inline-flex min-h-tap items-center justify-center gap-2 rounded-md text-base font-semibold disabled:opacity-60',
    variant === 'link' ? 'px-1' : 'px-5',
    VARIANTS[variant],
    className,
  );

export function Button({
  variant,
  className,
  type = 'button',
  ...props
}: ComponentProps<'button'> & { variant?: Variant }) {
  return <button type={type} className={buttonClass(variant, className)} {...props} />;
}

export const inputClass =
  'h-12 w-full min-w-0 rounded-md border border-line-strong bg-surface px-3 text-base aria-invalid:border-danger';

export function Card({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('rounded-lg border bg-surface p-5', className)} {...props} />;
}

/** Always in the page, so that screen readers notice the text when it appears. */
export function FormError({ id, text }: { id?: string; text: string | null }) {
  return (
    <p id={id} role="alert" className={cn('text-sm text-danger', text === null && 'sr-only')}>
      {text}
    </p>
  );
}

/** Nothing here (yet): what it means and what to do. */
export function EmptyState({
  icon,
  title,
  text,
  children,
}: {
  icon: ReactNode;
  title: string;
  text: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-lg border bg-surface px-5 py-10 text-center">
      <span className="text-ink-muted [&_svg]:size-10">{icon}</span>
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="max-w-prose text-ink-muted">{text}</p>
      {children}
    </div>
  );
}

/** Holds the place of something that is loading. */
export function Skeleton({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn('rounded-md bg-line motion-safe:animate-pulse', className)} />
  );
}

/** One column of text or forms. */
export function Narrow({ children }: { children: ReactNode }) {
  return <div className="mx-auto w-full max-w-lg space-y-6">{children}</div>;
}
