import { Controller, Get, Res } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';

import { LivenessResponseSchema, ReadinessResponseSchema } from '@celis/contracts';
import type { LivenessResponse, ReadinessResponse } from '@celis/contracts';

import { Public } from '../common/auth/auth.decorators.js';
import { NoRateLimit } from '../common/rate-limit/index.js';

import { HealthService } from './health.service.js';

import type { FastifyReply } from 'fastify';

/** Health probes. Served outside the /v1 prefix: /health/live and /health/ready. */
@ApiTags('health')
@NoRateLimit()
@Public()
@Controller('health')
export class HealthController {
  constructor(private readonly health: HealthService) {}

  @Get('live')
  @ApiOperation({ summary: 'Liveness: the process is up (no dependency checks)' })
  @ApiResponse({ status: 200, standardSchema: LivenessResponseSchema })
  live(): LivenessResponse {
    return { status: 'ok' };
  }

  @Get('ready')
  @ApiOperation({ summary: 'Readiness: database, Redis, Meilisearch and object storage' })
  @ApiResponse({ status: 200, standardSchema: ReadinessResponseSchema })
  @ApiResponse({ status: 503, standardSchema: ReadinessResponseSchema })
  async ready(@Res({ passthrough: true }) reply: FastifyReply): Promise<ReadinessResponse> {
    const result = await this.health.readiness();
    void reply.status(result.status === 'ok' ? 200 : 503).header('Cache-Control', 'no-store');
    return result;
  }
}
