import type { ReactNode } from 'react';

/** A page that has only something to say: not found, no access, an error. */
export function Notice({
  title,
  text,
  children,
}: {
  title: string;
  text: string;
  children?: ReactNode;
}) {
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <h1 className="text-xl font-semibold">{title}</h1>
      <p className="mt-2 mb-6 text-muted-foreground">{text}</p>
      {children}
    </div>
  );
}
