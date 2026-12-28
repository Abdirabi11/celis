import { z } from 'zod';

import { LocaleSchema } from '../auth.js';

/** An area's centre, never a user's position (blueprint §1.5). */
const CenterSchema = z.object({ lat: z.number(), lng: z.number() }).nullable();

export const DistrictSchema = z
  .object({ id: z.uuid(), slug: z.string(), name: z.string(), center: CenterSchema })
  .meta({ id: 'District' });
export type District = z.infer<typeof DistrictSchema>;

export const CitySchema = z
  .object({
    id: z.uuid(),
    slug: z.string(),
    name: z.string(),
    isLaunchCity: z.boolean(),
    center: CenterSchema,
    districts: z.array(DistrictSchema),
  })
  .meta({ id: 'City' });
export type City = z.infer<typeof CitySchema>;

export const RegionSchema = z
  .object({
    id: z.uuid(),
    slug: z.string(),
    countryCode: z.string().length(2),
    name: z.string(),
    cities: z.array(CitySchema),
  })
  .meta({ id: 'Region' });
export type Region = z.infer<typeof RegionSchema>;

/** GET /v1/locations. Launch cities come first, then names in alphabetical order. */
export const LocationsResponseSchema = z
  .object({ locale: LocaleSchema, regions: z.array(RegionSchema) })
  .meta({ id: 'LocationsResponse' });
export type LocationsResponse = z.infer<typeof LocationsResponseSchema>;
