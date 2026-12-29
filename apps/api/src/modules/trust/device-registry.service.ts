import { Injectable, Logger } from '@nestjs/common';

import type { Prisma } from '../../generated/prisma/client.js';

/** More accounts than this on one device are suspicious (one family shares a phone, a farm does not). */
export const MAX_ACCOUNTS_PER_DEVICE = 3;
export const MANY_ACCOUNTS_FLAG = 'many_accounts';

/**
 * Which accounts were used on which device (device_fingerprints). The device ID
 * comes from the client, so it is a hint for moderators, never proof.
 */
@Injectable()
export class DeviceRegistry {
  private readonly logger = new Logger('DeviceRegistry');

  /** Call it last in a transaction: it locks the device until the end. */
  async record(
    tx: Prisma.TransactionClient,
    deviceId: string,
    userId: string,
    now = new Date(),
  ): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`device:${deviceId}`}, 0))`;
    await tx.deviceFingerprint.upsert({
      where: { deviceId_userId: { deviceId, userId } },
      create: { deviceId, userId, firstSeen: now, lastSeen: now },
      update: { lastSeen: now },
    });
    // Rows of deleted accounts count too: deleting an account does not clean the device.
    const accounts = await tx.deviceFingerprint.count({ where: { deviceId } });
    if (accounts <= MAX_ACCOUNTS_PER_DEVICE) return;
    const flagged = await tx.$executeRaw`
      UPDATE device_fingerprints
      SET risk_flags = risk_flags || ${JSON.stringify([MANY_ACCOUNTS_FLAG])}::jsonb, updated_at = now()
      WHERE device_id = ${deviceId} AND NOT risk_flags @> ${JSON.stringify([MANY_ACCOUNTS_FLAG])}::jsonb`;
    if (flagged > 0) this.logger.warn({ deviceId, accounts }, 'Many accounts on one device');
  }
}
