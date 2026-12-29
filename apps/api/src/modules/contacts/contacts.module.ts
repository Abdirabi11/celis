import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/index.js';
import { BlocksModule } from '../blocks/index.js';
import { ListingsModule } from '../listings/index.js';
import { TrustModule } from '../trust/index.js';

import { ContactsController } from './contacts.controller.js';
import { ContactsService } from './contacts.service.js';

/** Call and WhatsApp handoff (blueprint §3.2, §4.4, §4.5). */
@Module({
  imports: [AuthModule, BlocksModule, ListingsModule, TrustModule],
  controllers: [ContactsController],
  providers: [ContactsService],
})
export class ContactsModule {}
