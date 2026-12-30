import { ArrowLeftIcon } from 'lucide-react';
import Link from 'next/link';

export function BackLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="inline-flex min-h-tap items-center gap-2 text-primary">
      <ArrowLeftIcon aria-hidden className="size-5 rtl:-scale-x-100" />
      {label}
    </Link>
  );
}
