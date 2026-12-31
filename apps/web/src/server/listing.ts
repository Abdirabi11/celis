import { ApiError } from '@celis/api-client';
import { ListingGoneSchema } from '@celis/contracts';
import type { AttributeSchema, ListingDetail, ListingGone } from '@celis/contracts';

import { createApi } from './api';

import type { Session } from './session';

/** `gone`: was online once and will not come back. null: never heard of, or not for this person. */
export type FoundListing =
  | { listing: ListingDetail; gone?: undefined }
  | { listing?: undefined; gone: ListingGone['gone'] }
  | null;

/** The listing as this person may see it. Asked for by the proxy (status 410) and by the page. */
export async function findListing(
  id: string,
  session: Session | null,
  forwardedFor: string | null,
): Promise<FoundListing> {
  try {
    const { deviceId, accessToken } = session ?? {};
    const api = createApi({
      forwardedFor,
      ...(deviceId && accessToken ? { deviceId, accessToken } : {}),
    });
    return { listing: await api.request('GET /v1/listings/{id}', { path: { id } }) };
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    // The session is over: like everybody else.
    if (session && [401, 403].includes(error.status)) return findListing(id, null, forwardedFor);
    if (error.status !== 404) throw error;
    const { data } = ListingGoneSchema.safeParse(error.details);
    return data ? { gone: data.gone } : null;
  }
}

/** The attributes that have a value, as label and text, in the order of the category. */
export function attributeRows(
  schemas: readonly AttributeSchema[],
  values: ListingDetail['attributes'],
  words: { yes: string; no: string; list: Intl.ListFormat },
): { key: string; label: string; text: string }[] {
  const textOf = (schema: AttributeSchema, value: unknown): string => {
    switch (schema.type) {
      case 'enum':
      case 'multi_enum':
        return words.list.format(
          [value].flat().flatMap((one) => {
            // Options that an admin removed since.
            const label = schema.options.find((option) => option.value === one)?.label;
            return label === undefined ? [] : [label];
          }),
        );
      case 'bool':
        return typeof value === 'boolean' ? words[value ? 'yes' : 'no'] : '';
      default:
        return typeof value === 'string' || typeof value === 'number' ? String(value) : '';
    }
  };
  return schemas.flatMap((schema) => {
    const text = textOf(schema, values[schema.key]);
    if (text === '') return [];
    // Options have it in their label: "128 GB", "1 TB".
    const hasOwnUnit = schema.type === 'int' || schema.type === 'decimal' || schema.type === 'text';
    const unit = schema.unit && hasOwnUnit ? ` ${schema.unit}` : '';
    return [{ key: schema.key, label: schema.label, text: text + unit }];
  });
}
