import { timingSafeEqual } from 'node:crypto';

import { Body, Controller, Headers, HttpCode, Param, Post } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { z } from 'zod';

import { ERROR_CODES } from '@celis/contracts';

import { Public } from '../../../common/auth/auth.decorators.js';
import { AppError } from '../../../common/errors/app-error.js';
import { RateLimit } from '../../../common/rate-limit/index.js';
import { InjectConfig } from '../../../config/config.module.js';
import { PrismaService } from '../../../infra/prisma/prisma.service.js';

import { SmsRouter } from './sms-router.js';

import type { AppConfig } from '../../../config/env.js';

export const WEBHOOK_SECRET_HEADER = 'x-webhook-secret';
const ProviderParamSchema = z.enum(['hormuud', 'telesom', 'aggregator']);
type ProviderParam = z.infer<typeof ProviderParamSchema>;

export function secretMatches(expected: string, given: string | undefined): boolean {
  if (given === undefined) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Delivery reports from SMS providers: POST /v1/webhooks/sms/:provider with the
 * shared secret in X-Webhook-Secret. Updates otp_requests.delivery_status.
 * Disabled (404) unless SMS_WEBHOOK_SECRET is set.
 */
@ApiExcludeController()
@Public()
@Controller('webhooks/sms')
export class SmsWebhookController {
  constructor(
    private readonly router: SmsRouter,
    private readonly prisma: PrismaService,
    @InjectConfig() private readonly config: AppConfig,
  ) {}

  @Post(':provider')
  @HttpCode(204)
  @RateLimit({ key: 'ip', bucket: 'sms-webhook', limit: 600, windowSec: 60 })
  async deliveryReport(
    @Param('provider', { schema: ProviderParamSchema }) providerName: ProviderParam,
    @Headers(WEBHOOK_SECRET_HEADER) secret: string | undefined,
    @Body() payload: unknown,
  ): Promise<void> {
    const expected = this.config.sms.webhookSecret;
    const provider = this.router.provider(providerName);
    if (!expected || !provider) throw new AppError(ERROR_CODES.NOT_FOUND, 'Not found');
    if (!secretMatches(expected, secret)) {
      throw new AppError(ERROR_CODES.UNAUTHENTICATED, 'Invalid webhook secret');
    }
    for (const report of provider.parseDeliveryReport(payload)) {
      await this.prisma.otpRequest.updateMany({
        where: { provider: providerName, providerMessageId: report.providerMessageId },
        data: { deliveryStatus: report.status },
      });
    }
  }
}
