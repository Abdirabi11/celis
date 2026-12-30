import { Injectable, Optional } from '@nestjs/common';

import type { ApiLocale } from '@celis/contracts';

import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { ReferenceCache } from '../../infra/reference-cache/reference-cache.js';

import type { AttributeType } from '../../generated/prisma/client.js';

const CACHE_MS = 60_000;

export interface CatalogAttribute {
  key: string;
  type: AttributeType;
  options: ReadonlySet<string>;
}

export interface CatalogCategory {
  id: string;
  slug: string;
  parentId: string | null;
  /** Root first, itself last. */
  path: string[];
  /** All languages, of every category in `path`. */
  names: string[];
  children: string[];
  /** Itself and everything below it. */
  subtree: string[];
  /** Filterable ones only. */
  attributes: CatalogAttribute[];
}

export interface CatalogPlace {
  id: string;
  slug: string;
  names: Record<ApiLocale, string>;
}

export interface Catalog {
  categories: ReadonlyMap<string, CatalogCategory>;
  cities: ReadonlyMap<string, CatalogPlace>;
  districts: ReadonlyMap<string, CatalogPlace & { cityId: string }>;
}

export interface CatalogRows {
  categories: {
    id: string;
    slug: string;
    parentId: string | null;
    translations: { name: string }[];
    attributes: { key: string; type: AttributeType; options: { valueKey: string }[] }[];
  }[];
  cities: PlaceRow[];
  districts: (PlaceRow & { cityId: string })[];
}

interface PlaceRow {
  id: string;
  slug: string;
  nameSo: string;
  nameEn: string;
  nameAr: string;
}

export function buildCatalog(rows: CatalogRows): Catalog {
  const byId = new Map(rows.categories.map((row) => [row.id, row]));
  const children = new Map<string, string[]>();
  for (const { id, parentId } of rows.categories) {
    if (parentId !== null) children.set(parentId, [...(children.get(parentId) ?? []), id]);
  }
  const subtree = (id: string): string[] => [id, ...(children.get(id) ?? []).flatMap(subtree)];
  const categories = new Map<string, CatalogCategory>();
  for (const row of rows.categories) {
    const path: (typeof row)[] = [];
    for (
      let current: typeof row | undefined = row;
      current && !path.includes(current);
      current = current.parentId === null ? undefined : byId.get(current.parentId)
    ) {
      path.unshift(current);
    }
    categories.set(row.id, {
      id: row.id,
      slug: row.slug,
      parentId: row.parentId,
      path: path.map((category) => category.id),
      names: [...new Set(path.flatMap((category) => category.translations.map((t) => t.name)))],
      children: children.get(row.id) ?? [],
      subtree: subtree(row.id),
      attributes: row.attributes.map(({ key, type, options }) => ({
        key,
        type,
        options: new Set(options.map((option) => option.valueKey)),
      })),
    });
  }
  const place = ({ id, slug, nameSo, nameEn, nameAr }: PlaceRow): CatalogPlace => ({
    id,
    slug,
    names: { so: nameSo, en: nameEn, ar: nameAr },
  });
  return {
    categories,
    cities: new Map(rows.cities.map((row) => [row.id, place(row)])),
    districts: new Map(
      rows.districts.map((row) => [row.id, { ...place(row), cityId: row.cityId }]),
    ),
  };
}

/**
 * Categories and places, for indexing, filters and card texts. Kept in memory until an
 * admin changes something; for at most a minute, in case Redis cannot tell.
 */
@Injectable()
export class SearchCatalog {
  private cache:
    { catalog: Promise<Catalog>; version: string | undefined; expiresAt: number } | undefined;

  constructor(
    private readonly prisma: PrismaService,
    /** Not in the worker, which reads everything again for each batch. */
    @Optional() private readonly changes?: ReferenceCache,
  ) {}

  async get(): Promise<Catalog> {
    // Before the tables: a change in between makes this copy old, never wrongly new.
    const version = await this.changes?.version();
    const { cache } = this;
    if (
      cache &&
      cache.expiresAt > Date.now() &&
      (version === undefined || version === cache.version)
    ) {
      return cache.catalog;
    }
    return this.refresh(version);
  }

  /** Reads everything again now. */
  refresh(version?: string): Promise<Catalog> {
    const entry = { catalog: this.load(), version, expiresAt: Date.now() + CACHE_MS };
    this.cache = entry;
    entry.catalog.catch(() => {
      // Do not keep a failure for a minute.
      if (this.cache === entry) this.cache = undefined;
    });
    return entry.catalog;
  }

  private async load(): Promise<Catalog> {
    const place = { id: true, slug: true, nameSo: true, nameEn: true, nameAr: true } as const;
    const [categories, cities, districts] = await Promise.all([
      this.prisma.category.findMany({
        orderBy: [{ sortOrder: 'asc' }, { slug: 'asc' }],
        select: {
          id: true,
          slug: true,
          parentId: true,
          translations: { select: { name: true } },
          attributes: {
            where: { isFilterable: true },
            select: { key: true, type: true, options: { select: { valueKey: true } } },
          },
        },
      }),
      this.prisma.city.findMany({ select: place }),
      this.prisma.district.findMany({ select: { ...place, cityId: true } }),
    ]);
    return buildCatalog({ categories, cities, districts });
  }
}
