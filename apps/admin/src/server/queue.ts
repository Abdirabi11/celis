import { QueueQuerySchema } from '@celis/contracts';

const FiltersSchema = QueueQuerySchema.pick({
  city: true,
  category: true,
  source: true,
  minAgeMinutes: true,
  minPriority: true,
  cursor: true,
});

export const QUEUE_PAGE_SIZE = 50;

/** The filters of an address, without what is empty or makes no sense. Never appeals against own decisions. */
export function queueQuery(params: Record<string, string | string[] | undefined>) {
  const given = Object.entries(params).filter(([, value]) => value !== '');
  const known = given.filter(([name, value]) => {
    const field = FiltersSchema.shape[name as keyof typeof FiltersSchema.shape] as
      (typeof FiltersSchema.shape)[keyof typeof FiltersSchema.shape] | undefined;
    return field?.safeParse(value).success ?? false;
  });
  return {
    ...FiltersSchema.parse(Object.fromEntries(known)),
    decidableByMe: 'true' as const,
    limit: QUEUE_PAGE_SIZE,
  };
}
