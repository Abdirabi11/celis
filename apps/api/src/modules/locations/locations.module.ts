import { Module } from '@nestjs/common';

import { LocationsController } from './locations.controller.js';
import { LocationsService } from './locations.service.js';

/** Regions → cities → districts (blueprint §1.5, §3.2). */
@Module({
  controllers: [LocationsController],
  providers: [LocationsService],
  exports: [LocationsService],
})
export class LocationsModule {}
