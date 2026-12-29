import { Injectable, Logger } from '@nestjs/common';

import { ERROR_CODES, OTP_RESEND_AFTER_SEC, OTP_TTL_SEC, parsePhone } from '@celis/contracts';
import type { ApiLocale, OtpRequestAccepted } from '@celis/contracts';
import { otpSmsText } from '@celis/i18n';

import { AppError } from '../../../common/errors/app-error.js';
import {
  consumeRateLimits,
  OTP_REQUEST_WINDOWS,
  RateLimitStore,
} from '../../../common/rate-limit/index.js';
import { InjectConfig } from '../../../config/config.module.js';
import { PrismaService } from '../../../infra/prisma/prisma.service.js';
import { DenyListService } from '../deny-list/deny-list.service.js';
import { SmsDeliveryError, SmsRouter } from '../sms/sms-router.js';
import { lockForVerification } from '../verification/locks.js';
import { identityRateKey, targetColumns } from '../verification/verification.js';

import {
  attemptsRemaining,
  generateOtpCode,
  hashOtpCode,
  otpCodeMatches,
  otpState,
} from './otp-code.js';

import type { AppConfig } from '../../../config/env.js';
import type { OtpRequest } from '../../../generated/prisma/client.js';
import type {
  OnVerified,
  RequestContext,
  VerificationTarget,
} from '../verification/verification.js';

/** Phone codes: sending them, and checking one exactly once. */
@Injectable()
export class OtpService {
  private readonly logger = new Logger('Otp');

  constructor(
    private readonly prisma: PrismaService,
    private readonly sms: SmsRouter,
    private readonly rateLimits: RateLimitStore,
    private readonly denyList: DenyListService,
    @InjectConfig() private readonly config: AppConfig,
  ) {}

  /**
   * Sends a code. The response is the same whether or not the number has an
   * account. Per-device and per-IP limits run in the guard; the per-number
   * limit runs here because only the service knows the normalised number.
   */
  async request(
    phoneInput: string,
    options: { target: VerificationTarget; locale: ApiLocale },
    context: RequestContext,
  ): Promise<OtpRequestAccepted> {
    const phone = this.parseSupportedPhone(phoneInput);
    const secret = this.config.auth.otpHmacSecret;

    await consumeRateLimits(
      this.rateLimits,
      OTP_REQUEST_WINDOWS.map(({ windowSec, limit }) => ({
        key: `rl:otp-request-phone:${identityRateKey(secret, phone.e164)}:${String(windowSec)}`,
        limit,
        windowMs: windowSec * 1000,
      })),
      { failClosed: true, buckets: ['otp-request-phone'], logger: this.logger },
    );

    // After the limits, so that nobody can look up many numbers here.
    await this.denyList.assertAllowed({ phone: phone.e164, deviceIds: [context.deviceId] });

    const code = generateOtpCode();
    const otp = await this.prisma.otpRequest.create({
      data: {
        identityValue: phone.e164,
        channel: 'sms',
        ...targetColumns(options.target),
        provider: 'pending',
        locale: options.locale,
        codeHash: hashOtpCode(secret, phone.e164, code),
        expiresAt: new Date(Date.now() + OTP_TTL_SEC * 1000),
        ip: context.ip ?? null,
        deviceId: context.deviceId ?? null,
      },
      select: { id: true },
    });

    try {
      const sent = await this.sms.send(
        phone.e164,
        otpSmsText(options.locale, code, OTP_TTL_SEC / 60),
        { purpose: 'otp', reference: otp.id, operator: phone.operator },
      );
      await this.prisma.otpRequest.update({
        where: { id: otp.id },
        data: {
          provider: sent.provider,
          providerMessageId: sent.providerMessageId,
          deliveryStatus: sent.status,
        },
      });
      if (sent.failedAttempts.length > 0) {
        this.logger.warn(
          { otpRequestId: otp.id, provider: sent.provider, failed: sent.failedAttempts },
          'OTP sent after provider fallback',
        );
      }
    } catch (error) {
      if (!(error instanceof SmsDeliveryError)) throw error;
      await this.prisma.otpRequest.update({
        where: { id: otp.id },
        data: { provider: 'none', deliveryStatus: 'failed' },
      });
      this.logger.error(
        { otpRequestId: otp.id, operator: phone.operator, attempts: error.attempts },
        'OTP could not be sent by any provider',
      );
      throw new AppError(
        ERROR_CODES.OTP_DELIVERY_FAILED,
        'Could not send the code. Try again shortly.',
        { cause: error },
      );
    }

    return { expiresInSec: OTP_TTL_SEC, resendAfterSec: OTP_RESEND_AFTER_SEC };
  }

  /**
   * Checks a code against the latest request for the number and purpose, then
   * consumes it and runs `onVerified` in one transaction.
   */
  async verify<T>(
    phoneInput: string,
    code: string,
    target: VerificationTarget,
    now: Date,
    onVerified: OnVerified<T>,
  ): Promise<T> {
    const { e164 } = this.parseSupportedPhone(phoneInput);
    const otp = await this.countAttempt(e164, target, now);

    if (!otpCodeMatches(this.config.auth.otpHmacSecret, e164, code, otp.codeHash)) {
      const remaining = attemptsRemaining(otp.attempts + 1);
      if (remaining === 0) throw attemptsExceeded();
      throw new AppError(ERROR_CODES.OTP_INVALID, 'The code is not correct', {
        details: { attemptsRemaining: remaining },
      });
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        await lockForVerification(tx, e164, target);
        const consumed = await tx.otpRequest.updateMany({
          where: { id: otp.id, consumedAt: null },
          data: { consumedAt: now },
        });
        if (consumed.count === 0) throw otpExpired();
        return onVerified(tx, { type: 'phone', value: e164, locale: otp.locale });
      });
    } catch (error) {
      if (error instanceof AppError && error.code === ERROR_CODES.CONSENT_REQUIRED) {
        // The code was right and the client will retry with consent: give the attempt back.
        await this.prisma.otpRequest.updateMany({
          where: { id: otp.id, attempts: { gt: 0 } },
          data: { attempts: { decrement: 1 } },
        });
      }
      throw error;
    }
  }

  /** Counts the attempt atomically before any comparison, so parallel guesses cannot exceed the limit. */
  private async countAttempt(
    e164: string,
    target: VerificationTarget,
    now: Date,
  ): Promise<OtpRequest> {
    const latest = await this.prisma.otpRequest.findFirst({
      where: { identityValue: e164, channel: 'sms', ...targetColumns(target) },
      orderBy: { createdAt: 'desc' },
    });
    if (!latest) throw otpExpired();
    assertUsable(latest, now);

    const counted = await this.prisma.otpRequest.updateMany({
      where: { id: latest.id, consumedAt: null, attempts: { lt: 5 }, expiresAt: { gt: now } },
      data: { attempts: { increment: 1 } },
    });
    if (counted.count === 0) {
      // Gone when the account that owned the number was deleted a moment ago.
      const fresh = await this.prisma.otpRequest.findUnique({ where: { id: latest.id } });
      if (fresh) assertUsable(fresh, now);
      throw otpExpired();
    }
    return latest;
  }

  private parseSupportedPhone(input: string) {
    const parsed = parsePhone(input, {
      allowInternational: this.config.auth.allowInternationalOtp,
    });
    if (!parsed.ok) {
      throw new AppError(
        ERROR_CODES.PHONE_NOT_SUPPORTED,
        parsed.reason === 'not_somali'
          ? 'Only Somali (+252) mobile numbers are supported'
          : 'Enter a valid mobile number',
        { details: { reason: parsed.reason } },
      );
    }
    return parsed;
  }
}

function assertUsable(otp: OtpRequest, now: Date): void {
  const state = otpState(otp, now);
  if (state === 'attempts_exceeded') throw attemptsExceeded();
  if (state !== 'usable') throw otpExpired();
}

function attemptsExceeded(): AppError {
  return new AppError(
    ERROR_CODES.OTP_ATTEMPTS_EXCEEDED,
    'Too many wrong codes. Request a new code.',
  );
}

function otpExpired(): AppError {
  return new AppError(
    ERROR_CODES.OTP_EXPIRED,
    'The code has expired or was already used. Request a new code.',
  );
}
