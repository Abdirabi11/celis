import { ChevronRightIcon } from 'lucide-react';
import Link from 'next/link';

/** The last one is the page itself. */
export function Breadcrumbs({
  label,
  items,
}: {
  label: string;
  items: { name: string; href: string }[];
}) {
  return (
    <nav aria-label={label}>
      <ol className="flex flex-wrap items-center gap-x-1 text-sm text-ink-muted">
        {items.map(({ name, href }, i) => (
          <li key={href} className="inline-flex items-center gap-1">
            {i > 0 && <ChevronRightIcon aria-hidden className="size-4 rtl:-scale-x-100" />}
            {i === items.length - 1 ? (
              <span aria-current="page">{name}</span>
            ) : (
              <Link
                href={href}
                prefetch={false}
                className="inline-flex min-h-tap min-w-tap items-center justify-center underline-offset-4 hover:underline"
              >
                {name}
              </Link>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
