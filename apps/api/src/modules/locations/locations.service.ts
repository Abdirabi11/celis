import { Injectable } from '@nestjs/common';

import type { ApiLocale, LocationsResponse } from '@celis/contracts';

import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { ReferenceCache } from '../../infra/reference-cache/reference-cache.js';

import type { CachedBody } from '../../infra/reference-cache/http-cache.js';

interface Named {
  slug: string;
  nameSo: string;
  nameEn: string;
  nameAr: string;
}

function nameOf(row: Named, locale: ApiLocale): string {
  const name = { so: row.nameSo, en: row.nameEn, ar: row.nameAr }[locale];
  // The columns are NOT NULL, so "missing" means blank here.
  return name.trim() === '' ? row.nameSo : name;
}

function centerOf(lat: number | null, lng: number | null) {
  return lat === null || lng === null ? null : { lat, lng };
}

@Injectable()
export class LocationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: ReferenceCache,
  ) {}

  /** Regions → cities → districts in one language, cached. */
  getTree(locale: ApiLocale): Promise<CachedBody> {
    return this.cache.get('locations', locale, () => this.build(locale));
  }

  /** Hook for the admin panel (Prompt 16): call after committing any location change. */
  async onChanged(): Promise<void> {
    await this.cache.invalidate('locations');
  }

  private async build(locale: ApiLocale): Promise<LocationsResponse> {
    const rows = await this.prisma.region.findMany({
      include: { cities: { include: { districts: true } } },
    });
    const collator = new Intl.Collator(locale);
    // Slugs break ties, so the same data always gives the same ETag.
    const byName = (a: { name: string; slug: string }, b: { name: string; slug: string }) =>
      collator.compare(a.name, b.name) || (a.slug < b.slug ? -1 : 1);

    const regions = rows.map((region) => ({
      id: region.id,
      slug: region.slug,
      countryCode: region.countryCode,
      name: nameOf(region, locale),
      cities: region.cities
        .map((city) => ({
          id: city.id,
          slug: city.slug,
          name: nameOf(city, locale),
          isLaunchCity: city.isLaunchCity,
          center: centerOf(city.lat, city.lng),
          districts: city.districts
            .map((district) => ({
              id: district.id,
              slug: district.slug,
              name: nameOf(district, locale),
              center: centerOf(district.centroidLat, district.centroidLng),
            }))
            .sort(byName),
        }))
        .sort((a, b) => Number(b.isLaunchCity) - Number(a.isLaunchCity) || byName(a, b)),
    }));
    const hasLaunchCity = (region: (typeof regions)[number]) =>
      Number(region.cities.some((city) => city.isLaunchCity));
    regions.sort((a, b) => hasLaunchCity(b) - hasLaunchCity(a) || byName(a, b));
    return { locale, regions };
  }
}
