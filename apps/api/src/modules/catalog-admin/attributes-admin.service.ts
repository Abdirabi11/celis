import { Injectable } from '@nestjs/common';

import { attributeIssues, AUDIT_ACTIONS, ERROR_CODES } from '@celis/contracts';
import type {
  AdminAttribute,
  AttributeUsage,
  CreateAttributeBody,
  LocalizedNames,
  UpdateAttributeBody,
} from '@celis/contracts';

import { AppError } from '../../common/errors/app-error.js';
import { Prisma } from '../../generated/prisma/client.js';
import { CategoriesService } from '../categories/index.js';
import { ListingEventsService } from '../listings/index.js';

import { CatalogEditor, changesOf, notFound } from './catalog-edit.js';
import { readCategories } from './catalog-reader.js';
import { checkSameIds, labelledIds } from './categories-admin.service.js';
import { perLocale } from './localized.js';

import type { StaffActor } from '../../common/auth/staff.js';
import type { Tx } from './catalog-edit.js';

type Options = CreateAttributeBody['options'];

/**
 * The fields of the posting form. Listings keep the values they have: a new or
 * changed field is asked for when a seller edits the details or posts again.
 */
@Injectable()
export class AttributesAdminService {
  constructor(
    private readonly editor: CatalogEditor,
    private readonly categories: CategoriesService,
    private readonly listingEvents: ListingEventsService,
  ) {}

  private readonly publish = () => this.categories.onChanged();

  create(
    actor: StaffActor,
    categoryId: string,
    body: CreateAttributeBody,
  ): Promise<AdminAttribute> {
    return this.editor.change(
      actor,
      async (tx, log) => {
        const [category] = await readCategories(tx, categoryId);
        if (!category) throw notFound('Category');
        const { _max } = await tx.categoryAttribute.aggregate({
          where: { categoryId },
          _max: { sortOrder: true },
        });
        const { id } = await tx.categoryAttribute.create({
          data: {
            categoryId,
            key: body.key,
            type: body.type,
            isRequired: body.required,
            isFilterable: body.filterable,
            unit: body.unit,
            validation: body.validation,
            sortOrder: _max.sortOrder === null ? 0 : _max.sortOrder + 10,
          },
          select: { id: true },
        });
        await saveLabels(tx, 'attribute', id, body.labels);
        await saveOptions(tx, id, body.options);
        // Listings can have values from an attribute with this key that was deleted before.
        if (body.filterable) await this.listingEvents.catalogChanged(tx, [categoryId], body.key);
        await log({
          action: AUDIT_ACTIONS.attributeCreated,
          entity: 'category_attribute',
          entityId: id,
          diff: { categoryId, after: { ...body } },
        });
        return getOne(tx, id);
      },
      this.publish,
    );
  }

  update(
    actor: StaffActor,
    id: string,
    { acknowledged = false, ...body }: UpdateAttributeBody,
  ): Promise<AdminAttribute> {
    return this.editor.change(
      actor,
      async (tx, log) => {
        const before = await getOne(tx, id);
        const next = { ...before, ...dropUndefined(body) };
        const issues = attributeIssues(before.type, next);
        if (issues.length > 0) {
          throw new AppError(ERROR_CODES.VALIDATION_FAILED, 'Request validation failed', {
            details: issues,
          });
        }
        const changes = changesOf(before, body);
        if (!changes) return before;

        const kept = new Set(next.options.map((option) => option.value));
        const removed = before.options.map((o) => o.value).filter((value) => !kept.has(value));
        if (removed.length > 0 && !acknowledged) {
          const usage = await usageOf(tx, before, removed);
          if (usage.listings > 0 || usage.savedSearches > 0) throw inUse(usage);
        }
        await tx.categoryAttribute.update({
          where: { id },
          data: {
            isRequired: next.required,
            isFilterable: next.filterable,
            unit: next.unit,
            validation: next.validation,
          },
        });
        if (body.labels) await saveLabels(tx, 'attribute', id, body.labels);
        if (body.options) await saveOptions(tx, id, body.options);
        if (next.filterable !== before.filterable) {
          await this.listingEvents.catalogChanged(tx, [before.categoryId], before.key);
        }
        await log({
          action: AUDIT_ACTIONS.attributeUpdated,
          entity: 'category_attribute',
          entityId: id,
          diff: { categoryId: before.categoryId, key: before.key, ...changes },
        });
        return getOne(tx, id);
      },
      this.publish,
    );
  }

  /** Values stay in the listings, so creating it again brings them back. */
  async delete(actor: StaffActor, id: string, acknowledged: boolean): Promise<void> {
    await this.editor.change(
      actor,
      async (tx, log) => {
        const before = await getOne(tx, id);
        const usage = await usageOf(tx, before);
        if (!acknowledged && (usage.isRequired || usage.listings > 0 || usage.savedSearches > 0)) {
          throw inUse(usage);
        }
        await tx.attributeTranslation.deleteMany({
          where: { entityId: { in: await labelledIds(tx, { id }) } },
        });
        await tx.categoryAttribute.delete({ where: { id } });
        if (before.filterable) {
          await this.listingEvents.catalogChanged(tx, [before.categoryId], before.key);
        }
        await log({
          action: AUDIT_ACTIONS.attributeDeleted,
          entity: 'category_attribute',
          entityId: id,
          diff: { categoryId: before.categoryId, before: { ...before }, usage: { ...usage } },
        });
      },
      this.publish,
    );
  }

  async order(actor: StaffActor, categoryId: string, ids: string[]): Promise<void> {
    await this.editor.change(
      actor,
      async (tx, log) => {
        const [category] = await readCategories(tx, categoryId);
        if (!category) throw notFound('Category');
        const before = category.attributes.map((attribute) => attribute.id);
        checkSameIds(before, ids);
        for (const [index, id] of ids.entries()) {
          await tx.categoryAttribute.update({ where: { id }, data: { sortOrder: index * 10 } });
        }
        await log({
          action: AUDIT_ACTIONS.attributesReordered,
          entity: 'category',
          entityId: categoryId,
          diff: { before, after: ids },
        });
      },
      this.publish,
    );
  }
}

const inUse = (usage: AttributeUsage) =>
  new AppError(
    ERROR_CODES.ATTRIBUTE_IN_USE,
    'It is required or in use. Send `acknowledged` to remove it anyway',
    { details: usage },
  );

const dropUndefined = <T extends object>(body: T) =>
  Object.fromEntries(Object.entries(body).filter(([, value]) => value !== undefined)) as {
    [K in keyof T]: Exclude<T[K], undefined>;
  };

async function getOne(tx: Tx, id: string): Promise<AdminAttribute> {
  const row = await tx.categoryAttribute.findUnique({
    where: { id },
    select: { categoryId: true },
  });
  const [category] = row ? await readCategories(tx, row.categoryId) : [];
  const attribute = category?.attributes.find((found) => found.id === id);
  if (!attribute) throw notFound('Attribute');
  return attribute;
}

async function saveLabels(
  tx: Tx,
  entityType: 'attribute' | 'option',
  entityId: string,
  labels: LocalizedNames,
): Promise<void> {
  await tx.attributeTranslation.deleteMany({ where: { entityType, entityId } });
  await tx.attributeTranslation.createMany({
    data: perLocale(labels).map(({ locale, name }) => ({
      entityType,
      entityId,
      locale,
      label: name,
    })),
  });
}

/** Makes the options exactly these. */
async function saveOptions(tx: Tx, attributeId: string, options: Options): Promise<void> {
  const gone = await tx.categoryAttributeOption.findMany({
    where: { attributeId, valueKey: { notIn: options.map((option) => option.value) } },
    select: { id: true },
  });
  const ids = gone.map((option) => option.id);
  await tx.attributeTranslation.deleteMany({ where: { entityId: { in: ids } } });
  await tx.categoryAttributeOption.deleteMany({ where: { id: { in: ids } } });
  for (const [index, { value, labels }] of options.entries()) {
    const sortOrder = index * 10;
    const { id } = await tx.categoryAttributeOption.upsert({
      where: { attributeId_valueKey: { attributeId, valueKey: value } },
      create: { attributeId, valueKey: value, sortOrder },
      update: { sortOrder },
      select: { id: true },
    });
    await saveLabels(tx, 'option', id, labels);
  }
}

/** Who has the attribute, or one of these options of it. */
async function usageOf(
  tx: Tx,
  { categoryId, key, required }: AdminAttribute,
  options?: readonly string[],
): Promise<AttributeUsage> {
  const uses = (json: Prisma.Sql) =>
    options === undefined
      ? Prisma.sql`jsonb_exists(${json}, ${key})`
      : // Works for one choice and for a list of them.
        Prisma.sql`jsonb_exists_any(${json} -> ${key}, ${[...options]}::text[])`;
  const [listings] = await tx.$queryRaw<{ total: number; active: number }[]>`
    SELECT count(*)::int AS total, (count(*) FILTER (WHERE status = 'active'))::int AS active
    FROM listings
    WHERE category_id = ${categoryId}::uuid AND ${uses(Prisma.sql`attributes`)}`;
  // Filters of this category or one above it; without a category they cover all of them.
  const [searches] = await tx.$queryRaw<{ total: number }[]>`
    WITH RECURSIVE path AS (
      SELECT id, parent_id, slug FROM categories WHERE id = ${categoryId}::uuid
      UNION
      SELECT c.id, c.parent_id, c.slug FROM categories c JOIN path p ON c.id = p.parent_id)
    SELECT count(*)::int AS total FROM saved_searches s
    WHERE s.deleted_at IS NULL AND ${uses(Prisma.sql`(s.query -> 'attrs')`)}
      AND (s.query ->> 'category' IS NULL OR s.query ->> 'category' IN (
        SELECT id::text FROM path UNION SELECT slug FROM path))`;
  return {
    isRequired: required,
    listings: listings?.total ?? 0,
    activeListings: listings?.active ?? 0,
    savedSearches: searches?.total ?? 0,
  };
}
