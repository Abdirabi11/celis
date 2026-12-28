import { Injectable, Logger } from '@nestjs/common';

import type { ApiLocale, CategoriesResponse } from '@celis/contracts';

import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { ReferenceCache } from '../../infra/reference-cache/reference-cache.js';

import { buildCategoryTree } from './category-tree.js';

import type { CachedBody } from '../../infra/reference-cache/http-cache.js';

@Injectable()
export class CategoriesService {
  private readonly logger = new Logger('Categories');

  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: ReferenceCache,
  ) {}

  /** The active category tree in one language, cached. */
  getTree(locale: ApiLocale): Promise<CachedBody> {
    return this.cache.get('categories', locale, () => this.build(locale));
  }

  /**
   * Hook for the admin panel (Prompt 16): call after committing any change to
   * categories, attributes, options or their translations.
   */
  async onChanged(): Promise<void> {
    await this.cache.invalidate('categories');
  }

  private async build(locale: ApiLocale): Promise<CategoriesResponse> {
    const locales = [...new Set<ApiLocale>([locale, 'so'])];
    const [rows, translations] = await Promise.all([
      this.prisma.category.findMany({
        where: { isActive: true },
        // The slug breaks ties, so the same data always gives the same ETag.
        orderBy: [{ sortOrder: 'asc' }, { slug: 'asc' }],
        include: {
          translations: { where: { locale: { in: locales } } },
          attributes: {
            orderBy: [{ sortOrder: 'asc' }, { key: 'asc' }],
            include: { options: { orderBy: [{ sortOrder: 'asc' }, { valueKey: 'asc' }] } },
          },
        },
      }),
      this.prisma.attributeTranslation.findMany({ where: { locale: { in: locales } } }),
    ]);
    const labels = new Map<string, Partial<Record<ApiLocale, string>>>();
    for (const { entityId, locale: language, label } of translations) {
      labels.set(entityId, { ...labels.get(entityId), [language]: label });
    }
    const categories = buildCategoryTree(rows, labels, locale, (attributeId) => {
      this.logger.error({ attributeId }, 'Ignoring invalid validation rules of an attribute');
    });
    return { locale, categories };
  }
}
