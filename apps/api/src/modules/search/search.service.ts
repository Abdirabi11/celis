import { Injectable, Logger } from '@nestjs/common';
import { MeilisearchApiError } from 'meilisearch';

import { ERROR_CODES } from '@celis/contracts';
import type {
  SavedSearchQuery,
  SearchListingsQuery,
  SearchListingsResponse,
  ValidationIssue,
} from '@celis/contracts';

import { AppError } from '../../common/errors/app-error.js';
import { BlocksService } from '../blocks/index.js';

import { CircuitBreaker } from './query/circuit-breaker.js';
import { MeiliListingSearch } from './query/meili-search.js';
import { PostgresListingSearch } from './query/postgres-search.js';
import { resolveSearch } from './query/resolve-search.js';
import { SearchCatalog } from './search-catalog.js';
import { SearchMetrics } from './search.metrics.js';

import type { ResolvedSearch, VisitorSearch } from './query/resolve-search.js';
import type { SearchPage } from './query/search-page.js';
import type { Catalog } from './search-catalog.js';

const PAUSE_AFTER_FAILURE_MS = 5_000;

/** GET /v1/listings: Meilisearch, or Postgres while that is down. */
@Injectable()
export class SearchService {
  private readonly logger = new Logger('Search');
  private readonly breaker = new CircuitBreaker(PAUSE_AFTER_FAILURE_MS);

  constructor(
    private readonly catalog: SearchCatalog,
    private readonly meili: MeiliListingSearch,
    private readonly postgres: PostgresListingSearch,
    private readonly metrics: SearchMetrics,
    private readonly blocks: BlocksService,
  ) {}

  /** `userId`: the signed-in visitor, who may be blocked by some sellers. */
  async search(query: SearchListingsQuery, userId?: string): Promise<SearchListingsResponse> {
    const catalog = await this.catalog.get();
    const search: VisitorSearch = {
      ...resolveOrThrow(query, catalog),
      hiddenSellerIds: userId === undefined ? [] : await this.blocks.blockersOf(userId),
    };
    const main = await this.tryMeilisearch(search, catalog);
    const page = main ?? (await this.searchPostgres(search));
    this.metrics.answered(main ? 'meilisearch' : 'postgres');
    return {
      listings: page.hits.map((hit) => ({
        id: hit.id,
        title: hit.title,
        priceMinor: hit.priceMinor,
        currency: hit.currency,
        city: catalog.cities.get(hit.cityId)?.names[search.locale] ?? '',
        district:
          hit.districtId === null
            ? null
            : (catalog.districts.get(hit.districtId)?.names[search.locale] ?? null),
        image: hit.image,
        blurhash: hit.blurhash,
        publishedAt: new Date(hit.publishedAt).toISOString(),
      })),
      nextCursor: page.nextCursor,
      total: page.total,
      facets: page.facets,
      degraded: main === null,
    };
  }

  /** For searches that are stored: throws like `search` when a filter does not exist. */
  async assertValid({ attrs, ...query }: SavedSearchQuery): Promise<void> {
    try {
      resolveOrThrow(
        { ...query, attrs: attrs ?? {}, limit: 1, fields: 'card', facets: false, locale: 'so' },
        await this.catalog.get(),
      );
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      const issues = error.details as ValidationIssue[];
      throw new AppError(error.code, error.message, {
        details: issues.map((issue) => ({ ...issue, path: `query.${issue.path}` })),
      });
    }
  }

  private async searchPostgres(search: VisitorSearch): Promise<SearchPage> {
    try {
      return await this.postgres.search(search);
    } catch (error) {
      this.logger.error({ err: error }, 'Postgres search failed too');
      throw new AppError(ERROR_CODES.SERVICE_UNAVAILABLE, 'Search is temporarily unavailable', {
        headers: { 'Retry-After': '5' },
        cause: error,
      });
    }
  }

  /** null: use the fallback. */
  private async tryMeilisearch(
    search: VisitorSearch,
    catalog: Catalog,
  ): Promise<SearchPage | null> {
    if (this.breaker.isOpen()) {
      this.metrics.fellBack('paused');
      return null;
    }
    try {
      const page = await this.meili.search(search, catalog);
      this.breaker.worked();
      return page;
    } catch (error) {
      this.breaker.failed();
      this.metrics.fellBack(error instanceof MeilisearchApiError ? 'refused' : 'unreachable');
      this.logger.error({ err: error }, 'Meilisearch failed, searching in Postgres');
      return null;
    }
  }
}

function resolveOrThrow(query: SearchListingsQuery, catalog: Catalog): ResolvedSearch {
  const resolved = resolveSearch(query, catalog);
  if ('search' in resolved) return resolved.search;
  throw new AppError(ERROR_CODES.VALIDATION_FAILED, 'Request validation failed', {
    details: resolved.issues,
  });
}
