import { Module } from '@nestjs/common';

import { AuditModule } from '../../common/audit/audit.service.js';
import { CategoriesModule } from '../categories/index.js';
import { ListingsModule } from '../listings/index.js';
import { LocationsModule } from '../locations/index.js';

import { AttributesAdminService } from './attributes-admin.service.js';
import { CatalogEditor } from './catalog-edit.js';
import { CategoriesAdminController } from './categories-admin.controller.js';
import { CategoriesAdminService } from './categories-admin.service.js';
import { LocationsAdminController } from './locations-admin.controller.js';
import { LocationsAdminService } from './locations-admin.service.js';

/** Admins edit categories, attributes and places here (blueprint §3.3). */
@Module({
  imports: [AuditModule, CategoriesModule, ListingsModule, LocationsModule],
  controllers: [CategoriesAdminController, LocationsAdminController],
  providers: [CatalogEditor, CategoriesAdminService, AttributesAdminService, LocationsAdminService],
})
export class CatalogAdminModule {}
