export type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** One value for each name, and no empty ones: plain forms send all of their fields. */
export const first = (
  params: Record<string, string | string[] | undefined>,
): Record<string, string> =>
  Object.fromEntries(
    Object.entries(params).flatMap(([name, value]) => {
      const text = Array.isArray(value) ? value[0] : value;
      return text ? [[name, text]] : [];
    }),
  );
