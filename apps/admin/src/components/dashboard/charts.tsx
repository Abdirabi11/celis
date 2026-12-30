import { cn } from '@/lib/utils';

import type { ReactNode } from 'react';

export interface Bar {
  key: string;
  label: string;
  value: number;
}

/** Lengths side by side, longest first. The number is always written next to the bar. */
export function BarList({ bars, label }: { bars: Bar[]; label: string }) {
  const max = Math.max(1, ...bars.map((bar) => bar.value));
  return (
    <ul aria-label={label} className="space-y-2 text-sm">
      {bars.map((bar) => (
        <li
          key={bar.key}
          title={`${bar.label}: ${bar.value.toLocaleString('en')}`}
          className="group grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)] items-center gap-3"
        >
          <span className="truncate">{bar.label}</span>
          <span className="flex items-center gap-2">
            <span
              aria-hidden
              className="h-4 min-w-px rounded-e-sm bg-primary group-hover:opacity-80"
              // Leaves room for the number.
              style={{ width: `calc((100% - 4rem) * ${String(bar.value / max)})` }}
            />
            <span className="tabular-nums">{bar.value.toLocaleString('en')}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Steps of 1, 2 or 5 × 10ⁿ: at most four lines. */
export function scale(max: number): { top: number; ticks: number[] } {
  const rough = Math.max(1, max) / 3;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = Math.max(1, ([1, 2, 5, 10].find((n) => n * power >= rough) ?? 10) * power);
  const count = Math.max(1, Math.ceil(max / step));
  return { top: count * step, ticks: Array.from({ length: count + 1 }, (_, i) => i * step) };
}

/** One column per day, with the exact numbers on hover, on focus and in the table. */
export function ColumnChart({
  bars,
  label,
  tableLabel,
  headings,
}: {
  bars: Bar[];
  label: string;
  tableLabel: string;
  headings: [string, string];
}) {
  const { top, ticks } = scale(Math.max(0, ...bars.map((bar) => bar.value)));
  // First, last, and some between.
  const every = Math.ceil(bars.length / 7);
  return (
    <figure aria-label={label}>
      <div className="relative ms-10 h-48">
        {ticks.map((tick) => (
          <div
            key={tick}
            aria-hidden
            className="absolute inset-x-0 border-t"
            style={{ bottom: `${String((tick / top) * 100)}%` }}
          >
            <span className="absolute end-full -translate-y-1/2 pe-2 text-xs text-muted-foreground tabular-nums">
              {tick.toLocaleString('en')}
            </span>
          </div>
        ))}
        <div className="absolute inset-0 flex">
          {bars.map((bar) => (
            <div
              key={bar.key}
              tabIndex={0}
              role="img"
              aria-label={`${bar.label}: ${bar.value.toLocaleString('en')}`}
              className="group relative flex h-full min-w-0 flex-1 items-end justify-center px-px outline-none"
            >
              <div
                className="w-full max-w-6 rounded-t-sm bg-primary group-hover:opacity-80 group-focus-visible:ring-2 group-focus-visible:ring-ring"
                style={{ height: `${String((bar.value / top) * 100)}%` }}
              />
              <span className="pointer-events-none absolute top-0 z-10 hidden rounded-md border bg-popover px-2 py-1 text-xs whitespace-nowrap shadow-md group-hover:block group-focus-visible:block">
                <strong className="block text-sm">{bar.value.toLocaleString('en')}</strong>
                <span className="text-muted-foreground">{bar.label}</span>
              </span>
            </div>
          ))}
        </div>
      </div>
      <div aria-hidden className="ms-10 flex pt-1 text-xs text-muted-foreground tabular-nums">
        {bars.map((bar, index) => (
          <span key={bar.key} className="flex min-w-0 flex-1 justify-center">
            <span className={cn('whitespace-nowrap', index % every !== 0 && 'hidden')}>
              {bar.label}
            </span>
          </span>
        ))}
      </div>
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-primary">{tableLabel}</summary>
        <DataTable
          headings={headings}
          rows={bars.map((bar) => [bar.label, bar.value.toLocaleString('en')])}
        />
      </details>
    </figure>
  );
}

/** The first column names the row, the others are numbers. */
export function DataTable({ headings, rows }: { headings: string[]; rows: ReactNode[][] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="border-b text-muted-foreground">
          <tr>
            {headings.map((heading, index) => (
              <th
                key={heading}
                scope="col"
                className={cn('py-2 pe-3 font-medium', index === 0 ? 'text-start' : 'text-end')}
              >
                {heading}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y">
          {rows.map((row, number) => (
            <tr key={number}>
              {row.map((cell, index) => (
                <td
                  key={headings[index]}
                  className={cn('py-2 pe-3', index > 0 && 'text-end tabular-nums')}
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
