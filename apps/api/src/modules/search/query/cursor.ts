import { createHash } from 'node:crypto';

import { z } from 'zod';

const PositionSchema = z.union([
  // newest, price_asc, price_desc: "after this value and ID". Exact, however the list changes.
  z.object({ k: z.number(), id: z.uuid() }),
  // relevance: "skip o results, of what was online at t".
  z.object({ o: z.number().int().positive(), t: z.number() }),
]);
const CursorSchema = z.object({ f: z.string(), p: PositionSchema });

/** Where the next page starts. Clients pass it back unread. */
export type CursorPosition = z.infer<typeof PositionSchema>;

/** Names a search without its page, so a cursor cannot be used for a different one. */
export function searchFingerprint(search: unknown): string {
  return createHash('sha256').update(JSON.stringify(search)).digest('base64url').slice(0, 10);
}

export function encodeCursor(fingerprint: string, position: CursorPosition): string {
  return Buffer.from(JSON.stringify({ f: fingerprint, p: position })).toString('base64url');
}

/** undefined when the cursor is damaged or belongs to another search. */
export function decodeCursor(fingerprint: string, cursor: string): CursorPosition | undefined {
  let json: unknown;
  try {
    json = JSON.parse(Buffer.from(cursor, 'base64url').toString());
  } catch {
    return undefined;
  }
  const parsed = CursorSchema.safeParse(json);
  return parsed.success && parsed.data.f === fingerprint ? parsed.data.p : undefined;
}
