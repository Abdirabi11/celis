import { createHash, timingSafeEqual } from 'node:crypto';

import { Controller, Get, Headers, Res } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Registry } from '@prometheus-io/client';

import { ERROR_CODES } from '@celis/contracts';

import { Public } from '../common/auth/auth.decorators.js';
import { AppError } from '../common/errors/app-error.js';
import { NoRateLimit } from '../common/rate-limit/index.js';
import { InjectConfig } from '../config/config.module.js';

import type { AppConfig } from '../config/env.js';
import type { FastifyReply } from 'fastify';

const digest = (value: string) => createHash('sha256').update(value).digest();

/** GET /metrics for Prometheus. "Not found" without the right token. */
@ApiExcludeController()
@NoRateLimit()
@Public()
@Controller('metrics')
export class MetricsController {
  constructor(
    private readonly registry: Registry,
    @InjectConfig() private readonly config: AppConfig,
  ) {}

  @Get()
  async metrics(
    @Headers('authorization') authorization: string | undefined,
    @Res() reply: FastifyReply,
  ): Promise<void> {
    const { metricsToken } = this.config;
    if (
      metricsToken === undefined ||
      !timingSafeEqual(digest(authorization ?? ''), digest(`Bearer ${metricsToken}`))
    ) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'Not found');
    }
    const body = await this.registry.metrics();
    void reply.header('cache-control', 'no-store').type(this.registry.contentType).send(body);
  }
}
