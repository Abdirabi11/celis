import { createContext, use } from 'react';
import { useTranslations } from 'use-intl';

import type { SellCatalog } from '@celis/selling/catalog';
import type { Field, Problem, SellForm } from '@celis/selling/form';
import type { SellState } from '@celis/selling/machine';

import { formatPrice } from '../lib/price';

import type { OpenDraft } from './host';

export interface Selling {
  draft: OpenDraft;
  state: SellState;
  catalog: SellCatalog;
  /** Where a field is, to scroll to it when something is wrong with it. */
  onPlaced: (field: Field, y: number) => void;
}

const SellingContext = createContext<Selling | null>(null);
export const SellingProvider = SellingContext.Provider;

export function useSelling(): Selling {
  const selling = use(SellingContext);
  if (!selling) throw new Error('Outside of the posting flow');
  return selling;
}

/** Changes some fields of the form. */
export function useChange() {
  const { controller } = useSelling().draft;
  return (change: Partial<SellForm>) => {
    controller.dispatch({ type: 'changed', change });
  };
}

const valuesOf = ({ min = 0, max = 0 }: Problem) => ({
  min: String(min),
  max: String(max),
  price: formatPrice(max),
});

/** What is wrong with a field, as text. */
export function useProblem(field: Field): string | undefined {
  const { problems } = useSelling().state;
  const t = useTranslations('sell.problems');
  const problem = problems.find((one) => one.field === field);
  return problem && t(problem.rule, valuesOf(problem));
}
