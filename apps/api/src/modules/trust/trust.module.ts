import { Module } from '@nestjs/common';

import { AuditModule } from '../../common/audit/audit.service.js';

import { DeviceRegistry } from './device-registry.service.js';
import { TrustService } from './trust.service.js';

/** Trust score, tiers and devices (blueprint §4.4, §4.5). The daily job is in worker/. */
@Module({
  imports: [AuditModule],
  providers: [TrustService, DeviceRegistry],
  exports: [TrustService, DeviceRegistry],
})
export class TrustModule {}
