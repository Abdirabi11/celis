import { Injectable, Logger } from '@nestjs/common';

import { ERROR_CODES, MAGIC_LINK_TTL_SEC, OTP_RESEND_AFTER_SEC } from '@celis/contracts';
import type { ApiLocale, MagicLinkApp, OtpRequestAccepted } from '@celis/contracts';
import { magicLinkEmail } from '@celis/i18n';

import { AppError } from '../../../common/errors/app-error.js';
import { uuidv7 } from '../../../common/ids/uuidv7.js';
import {
  consumeRateLimits,
  OTP_REQUEST_WINDOWS,
  RateLimitStore,
} from '../../../common/rate-limit/index.js';
import { InjectConfig } from '../../../config/config.module.js';
import { EmailProvider, EmailSendError } from '../../../infra/email/email-provider.js';
import { PrismaService } from '../../../infra/prisma/prisma.service.js';
import { DenyListService } from '../deny-list/deny-list.service.js';
import { lockForVerification } from '../verification/locks.js';
import { identityRateKey, targetColumns } from '../verification/verification.js';

import {
  createMagicLinkToken,
  hashesMatch,
  magicLinkUrl,
  parseMagicLinkToken,
} from './magic-link-token.js';

import type { AppConfig } from '../../../config/env.js';
import type {
  OnVerified,
  RequestContext,
  VerificationTarget,
} from '../verification/verification.js';

/** Email links: sending them, and redeeming one exactly once. */
@Injectable()
export class MagicLinkService {
  private readonly logger = new Logger('MagicLink');

  constructor(
    private readonly prisma: PrismaService,
    private readonly email: EmailProvider,
    private readonly rateLimits: RateLimitStore,
    private readonly denyList: DenyListService,
    @InjectConfig() private readonly config: AppConfig,
  ) {}

  /** Sends a link. `email` is already normalised (EmailInputSchema). Same answer for any address. */
  async request(
    email: string,
    options: { target: VerificationTarget; locale: ApiLocale; app?: MagicLinkApp },
    context: RequestContext,
  ): Promise<OtpRequestAccepted> {
    const rateKey = identityRateKey(this.config.auth.otpHmacSecret, email);
    await consumeRateLimits(
      this.rateLimits,
      OTP_REQUEST_WINDOWS.map(({ windowSec, limit }) => ({
        key: `rl:email-request-address:${rateKey}:${String(windowSec)}`,
        limit,
        windowMs: windowSec * 1000,
      })),
      { failClosed: true, buckets: ['email-request-address'], logger: this.logger },
    );

    await this.denyList.assertAllowed({ deviceIds: [context.deviceId] });

    const id = uuidv7();
    const { token, secretHash } = createMagicLinkToken(id);
    await this.prisma.otpRequest.create({
      data: {
        id,
        identityValue: email,
        channel: 'email',
        ...targetColumns(options.target),
        provider: 'pending',
        locale: options.locale,
        codeHash: secretHash,
        expiresAt: new Date(Date.now() + MAGIC_LINK_TTL_SEC * 1000),
        ip: context.ip ?? null,
        deviceId: context.deviceId ?? null,
      },
    });

    const { purpose } = options.target;
    const content = magicLinkEmail(options.locale, purpose, {
      url: magicLinkUrl(this.config.email.magicLinkUrls[options.app ?? 'web'], token, purpose),
      ttlMinutes: MAGIC_LINK_TTL_SEC / 60,
    });
    try {
      const sent = await this.email.send({ ...content, to: email, reference: id });
      await this.prisma.otpRequest.update({
        where: { id },
        data: {
          provider: this.email.name,
          providerMessageId: sent.providerMessageId,
          deliveryStatus: 'accepted',
        },
      });
    } catch (error) {
      if (!(error instanceof EmailSendError)) throw error;
      await this.prisma.otpRequest.update({
        where: { id },
        data: { provider: 'none', deliveryStatus: 'failed' },
      });
      this.logger.error({ requestId: id, reason: error.message }, 'Magic link could not be sent');
      throw new AppError(
        ERROR_CODES.EMAIL_DELIVERY_FAILED,
        'Could not send the email. Try again shortly.',
        { cause: error },
      );
    }
    return { expiresInSec: MAGIC_LINK_TTL_SEC, resendAfterSec: OTP_RESEND_AFTER_SEC };
  }

  /**
   * Redeems a link and runs `onVerified` in one transaction. Success also ends
   * every other open link for the same address and purpose.
   */
  async verify<T>(
    token: string,
    target: VerificationTarget,
    now: Date,
    onVerified: OnVerified<T>,
  ): Promise<T> {
    const parsed = parseMagicLinkToken(token);
    const request =
      parsed &&
      (await this.prisma.otpRequest.findFirst({
        where: { id: parsed.requestId, channel: 'email', ...targetColumns(target) },
      }));
    if (!request || !hashesMatch(request.codeHash, parsed.secretHash)) throw invalidLink();

    return this.prisma.$transaction(async (tx) => {
      await lockForVerification(tx, request.identityValue, target);
      const consumed = await tx.otpRequest.updateMany({
        where: { id: request.id, consumedAt: null, expiresAt: { gt: now } },
        data: { consumedAt: now },
      });
      if (consumed.count === 0) throw invalidLink();
      const result = await onVerified(tx, {
        type: 'email',
        value: request.identityValue,
        locale: request.locale,
      });
      await tx.otpRequest.updateMany({
        where: {
          identityValue: request.identityValue,
          channel: 'email',
          ...targetColumns(target),
          consumedAt: null,
        },
        data: { consumedAt: now },
      });
      return result;
    });
  }
}

function invalidLink(): AppError {
  return new AppError(
    ERROR_CODES.MAGIC_LINK_INVALID,
    'This link has expired or was already used. Request a new one.',
  );
}
