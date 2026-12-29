import type { StaffRole, TwoFactorSession, TwoFactorSetup } from '@celis/contracts';

import { totpCode, totpStep } from '../../src/modules/auth/index.js';

import type { PrismaClient } from '../../src/generated/prisma/client.js';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/** What an authenticator app does with the secret. `offset`: steps from now, e.g. 1 for the next code. */
export function authenticatorCode(secret: string, offset = 0): string {
  const bits = Array.from(secret, (c) => ALPHABET.indexOf(c).toString(2).padStart(5, '0')).join('');
  const bytes = (bits.match(/.{8}/g) ?? []).map((byte) => Number.parseInt(byte, 2));
  return totpCode(Buffer.from(bytes), totpStep(new Date()) + offset);
}

/** Gives the user a role and signs them in with a second factor. Returns the new access token. */
export async function makeStaff(
  app: NestFastifyApplication,
  prisma: PrismaClient,
  user: { id: string; token: string },
  role: StaffRole,
): Promise<{ token: string; secret: string }> {
  await prisma.user.update({ where: { id: user.id }, data: { role } });
  const post = async <T>(url: string, payload?: object): Promise<T> => {
    const response = await app.inject({
      method: 'POST',
      url: `/v1/admin/2fa/${url}`,
      headers: { authorization: `Bearer ${user.token}` },
      ...(payload ? { payload } : {}),
    });
    if (response.statusCode !== 200) throw new Error(`${url}: ${response.body}`);
    return response.json<T>();
  };
  const { secret } = await post<TwoFactorSetup>('setup');
  // The previous step's code, so that a test can still use the current one.
  const code = authenticatorCode(secret, -1);
  const { accessToken } = await post<TwoFactorSession>('verify', { code });
  return { token: accessToken, secret };
}
