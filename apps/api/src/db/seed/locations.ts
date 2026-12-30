import type { LocationsFile } from './data.js';
import type { Db } from './types.js';

/**
 * Adds missing regions (by slug), cities (by slug) and districts (by city + slug).
 * Existing ones stay as they are: admins edit them in the panel.
 */
export async function seedLocations(db: Db, file: LocationsFile): Promise<void> {
  for (const region of file.regions) {
    const regionNames = { nameSo: region.name.so, nameEn: region.name.en, nameAr: region.name.ar };
    const { id: regionId } = await db.region.upsert({
      where: { slug: region.slug },
      create: { slug: region.slug, countryCode: region.countryCode, ...regionNames },
      update: {},
      select: { id: true },
    });

    for (const city of region.cities) {
      const cityFields = {
        regionId,
        nameSo: city.name.so,
        nameEn: city.name.en,
        nameAr: city.name.ar,
        lat: city.lat,
        lng: city.lng,
        isLaunchCity: city.isLaunchCity,
      };
      const { id: cityId } = await db.city.upsert({
        where: { slug: city.slug },
        create: { slug: city.slug, ...cityFields },
        update: {},
        select: { id: true },
      });

      for (const district of city.districts) {
        const districtFields = {
          nameSo: district.name.so,
          nameEn: district.name.en,
          nameAr: district.name.ar,
          centroidLat: district.centroidLat ?? null,
          centroidLng: district.centroidLng ?? null,
        };
        await db.district.upsert({
          where: { cityId_slug: { cityId, slug: district.slug } },
          create: { cityId, slug: district.slug, ...districtFields },
          update: {},
        });
      }
    }
  }
}
