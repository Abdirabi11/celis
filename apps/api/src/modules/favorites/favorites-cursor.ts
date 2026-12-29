import { z } from 'zod';

const PositionSchema = z.tuple([z.number().int(), z.uuid()]);

export interface FavoritePosition {
  createdAt: Date;
  listingId: string;
}

export function encodeFavoritesCursor({ createdAt, listingId }: FavoritePosition): string {
  return Buffer.from(JSON.stringify([createdAt.getTime(), listingId])).toString('base64url');
}

/** undefined when the cursor is damaged. */
export function decodeFavoritesCursor(cursor: string): FavoritePosition | undefined {
  let json: unknown;
  try {
    json = JSON.parse(Buffer.from(cursor, 'base64url').toString());
  } catch {
    return undefined;
  }
  const { data } = PositionSchema.safeParse(json);
  const createdAt = new Date(data?.[0] ?? NaN);
  if (!data || Number.isNaN(createdAt.getTime())) return undefined;
  return { createdAt, listingId: data[1] };
}
