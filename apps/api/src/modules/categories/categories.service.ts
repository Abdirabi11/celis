import { Injectable, Logger } from '@nestjs/common';

import type { ApiLocale, AttributeSchema, CategoriesResponse } from '@celis/contracts';

import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { ReferenceCache } from '../../infra/reference-cache/reference-cache.js';

import { categoryRules } from './category-rules.js';
import { buildCategoryTree, toAttributeSchema } from './category-tree.js';

import type { Prisma } from '../../generated/prisma/client.js';
import type { CachedBody } from '../../infra/reference-cache/http-cache.js';
import type { CategoryRules } from './category-rules.js';

export interface ListingCategory {
  rules: CategoryRules;
  attributes: AttributeSchema[];
}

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
   * One category with its rules and attribute schemas, straight from the
   * database: a listing is checked against the current rules. null when unknown.
   */
  async findForListing(
    db: Pick<Prisma.TransactionClient, 'category'>,
    id: string,
  ): Promise<ListingCategory | null> {
    const row = await db.category.findUnique({
      where: { id },
      include: {
        parent: { select: { isActive: true, parent: { select: { isActive: true } } } },
        children: { where: { isActive: true }, select: { id: true } },
        attributes: { include: { options: true } },
      },
    });
    if (!row) return null;
    const isActive =
      row.isActive && row.parent?.isActive !== false && row.parent?.parent?.isActive !== false;
    return {
      rules: categoryRules({ ...row, isActive }),
      attributes: row.attributes.map((attribute) =>
        toAttributeSchema(attribute, new Map(), 'so', (attributeId) => {
          this.reportBadRules(attributeId);
        }),
      ),
    };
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
      this.reportBadRules(attributeId);
    });
    return { locale, categories };
  }

  private reportBadRules(attributeId: string): void {
    this.logger.error({ attributeId }, 'Ignoring invalid validation rules of an attribute');
  }
}
