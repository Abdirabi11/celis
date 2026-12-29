import { Injectable } from '@nestjs/common';

import { ERROR_CODES, STAFF_ROLES } from '@celis/contracts';

import { AppError } from '../../../common/errors/app-error.js';
import { PrismaService } from '../../../infra/prisma/prisma.service.js';

import type { Tx } from '../verification/verification.js';

/**
 * Phones and devices of banned accounts (blueprint §4.6 step 6). They get no
 * codes or links, so a banned person cannot simply sign up again.
 */
@Injectable()
export class DenyListService {
  constructor(private readonly prisma: PrismaService) {}

  async assertAllowed(
    value: { phone?: string; deviceIds?: (string | undefined)[] },
    db: Pick<Tx, 'deniedIdentifier'> = this.prisma,
  ): Promise<void> {
    const devices = (value.deviceIds ?? []).filter((id) => id !== undefined);
    const denied = await db.deniedIdentifier.findFirst({
      where: {
        OR: [
          ...(value.phone === undefined ? [] : [{ type: 'phone' as const, value: value.phone }]),
          { type: 'device', value: { in: devices } },
        ],
      },
      select: { id: true },
    });
    if (denied) {
      throw new AppError(ERROR_CODES.ACCOUNT_BANNED, 'This phone number or device is banned');
    }
  }

  /**
   * Everything the account signed in with. Not the devices that staff use too:
   * banning a test account must not lock a moderator out.
   */
  async add(tx: Tx, userId: string): Promise<void> {
    const [phones, devices] = await Promise.all([
      tx.userIdentity.findMany({
        where: { userId, type: 'phone' },
        select: { valueNormalized: true },
      }),
      tx.deviceFingerprint.findMany({ where: { userId }, select: { deviceId: true } }),
    ]);
    const deviceIds = devices.map((row) => row.deviceId);
    const staffDevices = await tx.deviceFingerprint.findMany({
      where: { deviceId: { in: deviceIds }, user: { role: { in: [...STAFF_ROLES] } } },
      select: { deviceId: true },
    });
    const shared = new Set(staffDevices.map((row) => row.deviceId));
    await tx.deniedIdentifier.createMany({
      data: [
        ...phones.map((row) => ({ type: 'phone' as const, value: row.valueNormalized, userId })),
        ...deviceIds
          .filter((deviceId) => !shared.has(deviceId))
          .map((value) => ({ type: 'device' as const, value, userId })),
      ],
      skipDuplicates: true,
    });
  }

  async remove(tx: Tx, userId: string): Promise<void> {
    await tx.deniedIdentifier.deleteMany({ where: { userId } });
  }
}
