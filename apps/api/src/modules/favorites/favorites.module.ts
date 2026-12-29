import { Module } from '@nestjs/common';

import { ListingsModule } from '../listings/index.js';
import { SearchModule } from '../search/index.js';

import { FavoritesController } from './favorites.controller.js';
import { FavoritesService } from './favorites.service.js';
import { SavedSearchesController } from './saved-searches/saved-searches.controller.js';
import { SavedSearchesService } from './saved-searches/saved-searches.service.js';

/** Favorites and saved searches (blueprint §3.2). */
@Module({
  imports: [ListingsModule, SearchModule],
  controllers: [FavoritesController, SavedSearchesController],
  providers: [FavoritesService, SavedSearchesService],
})
export class FavoritesModule {}
