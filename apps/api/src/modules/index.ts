// Feature modules (blueprint §3.1). Each folder is a boundary: see its README.
import { AdminModule } from './admin/index.js';
import { AuthModule } from './auth/index.js';
import { CategoriesModule } from './categories/index.js';
import { FavoritesModule } from './favorites/index.js';
import { ListingsModule } from './listings/index.js';
import { LocationsModule } from './locations/index.js';
import { MediaModule } from './media/index.js';
import { ModerationModule } from './moderation/index.js';
import { NotificationsModule } from './notifications/index.js';
import { ReportsModule } from './reports/index.js';
import { SearchModule } from './search/index.js';
import { UsersModule } from './users/index.js';

export const FEATURE_MODULES = [
  AuthModule,
  UsersModule,
  CategoriesModule,
  LocationsModule,
  MediaModule,
  ListingsModule,
  SearchModule,
  FavoritesModule,
  ReportsModule,
  ModerationModule,
  NotificationsModule,
  AdminModule,
];
