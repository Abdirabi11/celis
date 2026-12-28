// Public API of the categories module. Other modules import ONLY from this file
// (enforced by the celis/module-boundaries ESLint rule).
export { CategoriesModule } from './categories.module.js';
export { CategoriesService } from './categories.service.js';
export type { ListingCategory } from './categories.service.js';
export {
  categoryRules,
  isLeaf,
  isPriceInBounds,
  listingExpiresAt,
  needsCategoryReview,
} from './category-rules.js';
export type { CategoryRules } from './category-rules.js';
