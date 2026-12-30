// Feature modules (blueprint §3.1). Each folder is a boundary: see its README.
import { AdminModule } from './admin/index.js';
import { AuthModule } from './auth/index.js';
import { BlocksModule } from './blocks/index.js';
import { CatalogAdminModule } from './catalog-admin/index.js';
import { CategoriesModule } from './categories/index.js';
import { ContactsModule } from './contacts/index.js';
import { FavoritesModule } from './favorites/index.js';
import { ListingsModule } from './listings/index.js';
import { LocationsModule } from './locations/index.js';
import { MediaModule } from './media/index.js';
import { ModerationModule } from './moderation/index.js';
import { NotificationsModule } from './notifications/index.js';
import { ReportsModule } from './reports/index.js';
import { SearchModule } from './search/index.js';
import { TrustModule } from './trust/index.js';
import { UsersModule } from './users/index.js';

export const FEATURE_MODULES = [
  AuthModule,
  TrustModule,
  UsersModule,
  CategoriesModule,
  LocationsModule,
  MediaModule,
  ListingsModule,
  SearchModule,
  FavoritesModule,
  ContactsModule,
  BlocksModule,
  ReportsModule,
  ModerationModule,
  NotificationsModule,
  AdminModule,
  CatalogAdminModule,
];
