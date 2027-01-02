'use client';

import { useLocale, useTranslations } from 'next-intl';
import { createContext, use } from 'react';

import type { SellCatalog } from '@celis/selling/catalog';
import type { SellController } from '@celis/selling/controller';
import type { Field, Problem } from '@celis/selling/form';
import type { SellEvent, SellState } from '@celis/selling/machine';

import { formatPrice } from '@/server/format';

export interface Selling {
  state: SellState;
  dispatch: (event: SellEvent) => void;
  controller: SellController;
  catalog: SellCatalog;
}

const SellingContext = createContext<Selling | null>(null);
export const SellingProvider = SellingContext.Provider;

export function useSelling(): Selling {
  const selling = use(SellingContext);
  if (!selling) throw new Error('Outside of the posting flow');
  return selling;
}

/** What is wrong with a field, as text; null when nothing is. */
export function useProblem(field: Field): string | null {
  const { problems } = useSelling().state;
  const t = useTranslations('sell.problems');
  const locale = useLocale();
  const problem = problems.find((one) => one.field === field);
  return problem ? t(problem.rule, valuesOf(problem, locale)) : null;
}

const valuesOf = ({ min = 0, max = 0 }: Problem, locale: ReturnType<typeof useLocale>) => ({
  min: String(min),
  max: String(max),
  price: formatPrice(max, 'USD', locale),
});
