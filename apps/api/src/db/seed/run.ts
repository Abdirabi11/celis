import { seedAdmin, type AdminSeedResult } from './admin.js';
import { seedBannedTerms } from './banned-terms.js';
import { seedCategories } from './categories.js';
import { seedLocations } from './locations.js';

import type { PrismaClient } from '../../generated/prisma/client.js';
import type { SeedData } from './data.js';
import type { AdminSeedInput } from './env.js';

export interface SeedSummary {
  admin: AdminSeedResult;
  counts: {
    regions: number;
    cities: number;
    districts: number;
    categories: number;
    categoryTranslations: number;
    categoryAttributes: number;
    categoryAttributeOptions: number;
    attributeTranslations: number;
    bannedTerms: number;
    adminUsers: number;
  };
}

/**
 * Seeds all reference data in one transaction (all or nothing).
 * Idempotent: it only adds what is missing, by natural key. What admins changed in
 * the panel stays; what they deleted comes back, so they switch things off instead.
 */
export async function runSeed(
  prisma: PrismaClient,
  data: SeedData,
  admin: AdminSeedInput,
): Promise<SeedSummary> {
  const adminResult = await prisma.$transaction(
    async (tx) => {
      await seedLocations(tx, data.locations);
      await seedCategories(tx, data.categories);
      await seedBannedTerms(tx, data.bannedTerms);
      return seedAdmin(tx, admin);
    },
    { timeout: 120_000, maxWait: 10_000 },
  );

  const [
    regions,
    cities,
    districts,
    categories,
    categoryTranslations,
    categoryAttributes,
    categoryAttributeOptions,
    attributeTranslations,
    bannedTerms,
    adminUsers,
  ] = await Promise.all([
    prisma.region.count(),
    prisma.city.count(),
    prisma.district.count(),
    prisma.category.count(),
    prisma.categoryTranslation.count(),
    prisma.categoryAttribute.count(),
    prisma.categoryAttributeOption.count(),
    prisma.attributeTranslation.count(),
    prisma.bannedTerm.count(),
    prisma.user.count({ where: { role: 'admin' } }),
  ]);

  return {
    admin: adminResult,
    counts: {
      regions,
      cities,
      districts,
      categories,
      categoryTranslations,
      categoryAttributes,
      categoryAttributeOptions,
      attributeTranslations,
      bannedTerms,
      adminUsers,
    },
  };
}
