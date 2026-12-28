import type { AdminSeedInput } from './env.js';
import type { Db } from './types.js';

export type AdminSeedResult = 'skipped' | 'created' | 'updated';

/**
 * Creates (or promotes) the bootstrap admin from SEED_ADMIN_PHONE / SEED_ADMIN_EMAIL.
 * No identity is hard-coded: with neither variable set, nothing happens.
 */
export async function seedAdmin(db: Db, input: AdminSeedInput): Promise<AdminSeedResult> {
  const wanted = [
    ...(input.phone === undefined ? [] : [{ type: 'phone' as const, value: input.phone }]),
    ...(input.email === undefined ? [] : [{ type: 'email' as const, value: input.email }]),
  ];
  if (wanted.length === 0) return 'skipped';

  const existing = await db.userIdentity.findMany({
    where: { valueNormalized: { in: wanted.map((w) => w.value) } },
    select: { userId: true, valueNormalized: true },
  });
  const userIds = [...new Set(existing.map((i) => i.userId))];
  if (userIds.length > 1) {
    throw new Error('SEED_ADMIN_PHONE and SEED_ADMIN_EMAIL belong to two different users');
  }

  let userId = userIds[0];
  const result: AdminSeedResult = userId === undefined ? 'created' : 'updated';
  if (userId === undefined) {
    ({ id: userId } = await db.user.create({
      data: { displayName: 'Celis Admin', role: 'admin', status: 'active', locale: 'so' },
      select: { id: true },
    }));
  } else {
    await db.user.update({
      where: { id: userId },
      data: { role: 'admin', status: 'active', deletedAt: null },
    });
  }

  const known = new Set(existing.map((i) => i.valueNormalized));
  const hasPrimary = existing.length > 0;
  for (const [index, identity] of wanted.entries()) {
    if (known.has(identity.value)) continue;
    await db.userIdentity.create({
      data: {
        userId,
        type: identity.type,
        valueNormalized: identity.value,
        verifiedAt: new Date(),
        isPrimary: !hasPrimary && index === 0,
      },
    });
  }
  return result;
}
