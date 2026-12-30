import { Injectable } from '@nestjs/common';

import { AUDIT_ACTIONS } from '@celis/contracts';
import type {
  AdminCity,
  AdminDistrict,
  AdminLocations,
  AdminRegion,
  CreateCityBody,
  CreateDistrictBody,
  CreateRegionBody,
  UpdateCityBody,
  UpdateDistrictBody,
  UpdateRegionBody,
} from '@celis/contracts';

import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { LocationsService } from '../locations/index.js';

import { CatalogEditor, changesOf, conflict, invalid, notFound } from './catalog-edit.js';

import type { StaffActor } from '../../common/auth/staff.js';
import type { Prisma } from '../../generated/prisma/client.js';
import type { CatalogEntry, Tx } from './catalog-edit.js';

const DISTRICT = {
  _count: { select: { listings: true } },
} as const satisfies Prisma.DistrictInclude;
const CITY = {
  districts: { include: DISTRICT, orderBy: [{ nameSo: 'asc' }, { slug: 'asc' }] },
  _count: { select: { listings: true, users: true } },
} as const satisfies Prisma.CityInclude;
const REGION = {
  cities: { include: CITY, orderBy: [{ nameSo: 'asc' }, { slug: 'asc' }] },
} as const satisfies Prisma.RegionInclude;

type PlaceKind = 'region' | 'city' | 'district';

@Injectable()
export class LocationsAdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly editor: CatalogEditor,
    private readonly locations: LocationsService,
  ) {}

  private readonly publish = () => this.locations.onChanged();

  async list(): Promise<AdminLocations> {
    const regions = await this.prisma.region.findMany({
      include: REGION,
      orderBy: [{ nameSo: 'asc' }, { slug: 'asc' }],
    });
    return { regions: regions.map(toRegion) };
  }

  createRegion(actor: StaffActor, body: CreateRegionBody): Promise<AdminRegion> {
    return this.create(actor, 'region', body, async (tx) =>
      toRegion(
        await tx.region.create({
          data: { slug: body.slug, ...nameColumns(body.names) },
          include: REGION,
        }),
      ),
    );
  }

  createCity(actor: StaffActor, body: CreateCityBody): Promise<AdminCity> {
    const { names, center, ...fields } = body;
    return this.create(actor, 'city', body, async (tx) => {
      await checkRegion(tx, body.regionId);
      return toCity(
        await tx.city.create({
          data: { ...fields, ...nameColumns(names), lat: center?.lat, lng: center?.lng },
          include: CITY,
        }),
      );
    });
  }

  createDistrict(actor: StaffActor, body: CreateDistrictBody): Promise<AdminDistrict> {
    const { names, center, ...fields } = body;
    return this.create(actor, 'district', body, async (tx) => {
      const city = await tx.city.findUnique({ where: { id: body.cityId }, select: { id: true } });
      if (!city) throw invalid('cityId', 'is not a city');
      return toDistrict(
        await tx.district.create({
          data: {
            ...fields,
            ...nameColumns(names),
            centroidLat: center?.lat,
            centroidLng: center?.lng,
          },
          include: DISTRICT,
        }),
      );
    });
  }

  updateRegion(actor: StaffActor, id: string, body: UpdateRegionBody): Promise<AdminRegion> {
    return this.update(actor, 'region', id, body, getRegion, async (tx) => {
      await tx.region.update({ where: { id }, data: nameColumns(body.names) });
    });
  }

  /** Switching the launch flag off stops new listings there; the ones online stay. */
  updateCity(actor: StaffActor, id: string, body: UpdateCityBody): Promise<AdminCity> {
    return this.update(actor, 'city', id, body, getCity, async (tx) => {
      const { names, center, ...fields } = body;
      if (body.regionId !== undefined) await checkRegion(tx, body.regionId);
      await tx.city.update({
        where: { id },
        data: {
          ...fields,
          ...(names ? nameColumns(names) : {}),
          ...(center === undefined ? {} : { lat: center?.lat ?? null, lng: center?.lng ?? null }),
        },
      });
    });
  }

  updateDistrict(actor: StaffActor, id: string, body: UpdateDistrictBody): Promise<AdminDistrict> {
    return this.update(actor, 'district', id, body, getDistrict, async (tx) => {
      const { names, center } = body;
      await tx.district.update({
        where: { id },
        data: {
          ...(names ? nameColumns(names) : {}),
          ...(center === undefined
            ? {}
            : { centroidLat: center?.lat ?? null, centroidLng: center?.lng ?? null }),
        },
      });
    });
  }

  deleteRegion(actor: StaffActor, id: string): Promise<void> {
    return this.delete(actor, 'region', id, async (tx) => {
      const region = await getRegion(tx, id);
      if (region.cities.length > 0) throw conflict('has_children', 'Delete its cities first');
      await tx.region.delete({ where: { id } });
      return region;
    });
  }

  deleteCity(actor: StaffActor, id: string): Promise<void> {
    return this.delete(actor, 'city', id, async (tx) => {
      const city = await getCity(tx, id);
      if (city.districts.length > 0) throw conflict('has_children', 'Delete its districts first');
      const users = await tx.user.count({ where: { defaultCityId: id } });
      if (city.listings > 0 || users > 0) {
        throw conflict('in_use', 'Listings or users are in this city', {
          listings: city.listings,
          users,
        });
      }
      await tx.city.delete({ where: { id } });
      return city;
    });
  }

  deleteDistrict(actor: StaffActor, id: string): Promise<void> {
    return this.delete(actor, 'district', id, async (tx) => {
      // The database would only empty the field of the listings.
      await tx.$queryRaw`SELECT 1 FROM districts WHERE id = ${id}::uuid FOR UPDATE`;
      const district = await getDistrict(tx, id);
      if (district.listings > 0) {
        throw conflict('in_use', 'Listings are in this district', { listings: district.listings });
      }
      await tx.district.delete({ where: { id } });
      return district;
    });
  }

  private create<T extends { id: string }>(
    actor: StaffActor,
    entity: PlaceKind,
    body: object,
    run: (tx: Tx) => Promise<T>,
  ): Promise<T> {
    return this.editor.change(
      actor,
      async (tx, log) => {
        const place = await run(tx);
        await log({
          action: AUDIT_ACTIONS.placeCreated,
          entity,
          entityId: place.id,
          diff: { after: { ...body } },
        });
        return place;
      },
      this.publish,
    );
  }

  private update<T extends object>(
    actor: StaffActor,
    entity: PlaceKind,
    id: string,
    body: object,
    get: (tx: Tx, id: string) => Promise<T>,
    run: (tx: Tx) => Promise<void>,
  ): Promise<T> {
    return this.editor.change(
      actor,
      async (tx, log) => {
        const before = await get(tx, id);
        const changes = changesOf(before, body);
        if (!changes) return before;
        await run(tx);
        await log({ action: AUDIT_ACTIONS.placeUpdated, entity, entityId: id, diff: changes });
        return get(tx, id);
      },
      this.publish,
    );
  }

  private async delete(
    actor: StaffActor,
    entity: PlaceKind,
    id: string,
    run: (tx: Tx) => Promise<{ slug: string; names: { so: string; en: string; ar: string } }>,
  ): Promise<void> {
    await this.editor.change(
      actor,
      async (tx, log) => {
        const { slug, names } = await run(tx);
        const entry: CatalogEntry = {
          action: AUDIT_ACTIONS.placeDeleted,
          entity,
          entityId: id,
          diff: { before: { slug, names } },
        };
        await log(entry);
      },
      this.publish,
    );
  }
}

async function checkRegion(tx: Tx, id: string): Promise<void> {
  const region = await tx.region.findUnique({ where: { id }, select: { id: true } });
  if (!region) throw invalid('regionId', 'is not a region');
}

async function getRegion(tx: Tx, id: string): Promise<AdminRegion> {
  const row = await tx.region.findUnique({ where: { id }, include: REGION });
  if (!row) throw notFound('Region');
  return toRegion(row);
}
async function getCity(tx: Tx, id: string): Promise<AdminCity> {
  const row = await tx.city.findUnique({ where: { id }, include: CITY });
  if (!row) throw notFound('City');
  return toCity(row);
}
async function getDistrict(tx: Tx, id: string): Promise<AdminDistrict> {
  const row = await tx.district.findUnique({ where: { id }, include: DISTRICT });
  if (!row) throw notFound('District');
  return toDistrict(row);
}

const nameColumns = (names: { so: string; en: string; ar: string }) => ({
  nameSo: names.so,
  nameEn: names.en,
  nameAr: names.ar,
});
const namesOf = (row: { nameSo: string; nameEn: string; nameAr: string }) => ({
  so: row.nameSo,
  en: row.nameEn,
  ar: row.nameAr,
});
const centerOf = (lat: number | null, lng: number | null) =>
  lat === null || lng === null ? null : { lat, lng };

const toDistrict = (
  row: Prisma.DistrictGetPayload<{ include: typeof DISTRICT }>,
): AdminDistrict => ({
  id: row.id,
  cityId: row.cityId,
  slug: row.slug,
  names: namesOf(row),
  center: centerOf(row.centroidLat, row.centroidLng),
  listings: row._count.listings,
});
const toCity = (row: Prisma.CityGetPayload<{ include: typeof CITY }>): AdminCity => ({
  id: row.id,
  regionId: row.regionId,
  slug: row.slug,
  names: namesOf(row),
  center: centerOf(row.lat, row.lng),
  isLaunchCity: row.isLaunchCity,
  listings: row._count.listings,
  districts: row.districts.map(toDistrict),
});
const toRegion = (row: Prisma.RegionGetPayload<{ include: typeof REGION }>): AdminRegion => ({
  id: row.id,
  slug: row.slug,
  names: namesOf(row),
  cities: row.cities.map(toCity),
});
