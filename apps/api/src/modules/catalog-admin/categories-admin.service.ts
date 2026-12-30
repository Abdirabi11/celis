import { Injectable } from '@nestjs/common';

import { AUDIT_ACTIONS, MAX_CATEGORY_DEPTH } from '@celis/contracts';
import type {
  AdminCategories,
  AdminCategory,
  CreateCategoryBody,
  OrderCategoriesBody,
  UpdateCategoryBody,
} from '@celis/contracts';

import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { CategoriesService } from '../categories/index.js';
import { ListingEventsService } from '../listings/index.js';

import { CatalogEditor, changesOf, conflict, invalid, notFound } from './catalog-edit.js';
import { readCategories } from './catalog-reader.js';
import { perLocale } from './localized.js';

import type { StaffActor } from '../../common/auth/staff.js';
import type { Tx } from './catalog-edit.js';

interface Node {
  id: string;
  parentId: string | null;
}

@Injectable()
export class CategoriesAdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly editor: CatalogEditor,
    private readonly categories: CategoriesService,
    private readonly listingEvents: ListingEventsService,
  ) {}

  private readonly publish = () => this.categories.onChanged();

  async list(): Promise<AdminCategories> {
    return { categories: await readCategories(this.prisma) };
  }

  create(actor: StaffActor, body: CreateCategoryBody): Promise<AdminCategory> {
    const { names, reviewAbovePriceMinor, maxPriceMinor, ...fields } = body;
    return this.editor.change(
      actor,
      async (tx, log) => {
        await checkParent(tx, body.parentId, null);
        const { id } = await tx.category.create({
          data: {
            ...fields,
            reviewAbovePriceMinor: toBigInt(reviewAbovePriceMinor) ?? null,
            maxPriceMinor: toBigInt(maxPriceMinor) ?? null,
            sortOrder: await nextPosition(tx, body.parentId),
            translations: { create: perLocale(names) },
          },
          select: { id: true },
        });
        await log({
          action: AUDIT_ACTIONS.categoryCreated,
          entity: 'category',
          entityId: id,
          diff: { after: { ...body } },
        });
        return getOne(tx, id);
      },
      this.publish,
    );
  }

  update(actor: StaffActor, id: string, body: UpdateCategoryBody): Promise<AdminCategory> {
    return this.editor.change(
      actor,
      async (tx, log) => {
        const before = await getOne(tx, id);
        const changes = changesOf(before, body);
        if (!changes) return before;
        const { names, reviewAbovePriceMinor, maxPriceMinor, parentId, ...fields } = body;
        const moves = parentId !== undefined && parentId !== before.parentId;
        if (moves) await checkParent(tx, parentId, id);
        await tx.category.update({
          where: { id },
          data: {
            ...fields,
            reviewAbovePriceMinor: toBigInt(reviewAbovePriceMinor),
            maxPriceMinor: toBigInt(maxPriceMinor),
            ...(moves ? { parentId, sortOrder: await nextPosition(tx, parentId) } : {}),
          },
        });
        if (names) {
          await tx.categoryTranslation.deleteMany({ where: { categoryId: id } });
          await tx.categoryTranslation.createMany({
            data: perLocale(names).map((row) => ({ ...row, categoryId: id })),
          });
        }
        // Search documents contain the names and IDs of all categories above a listing.
        if (names || moves) {
          await this.listingEvents.catalogChanged(tx, subtree(await readTree(tx), id));
        }
        await log({
          action: AUDIT_ACTIONS.categoryUpdated,
          entity: 'category',
          entityId: id,
          diff: { ...changes },
        });
        return getOne(tx, id);
      },
      this.publish,
    );
  }

  /** Only an unused one. Others can be switched off instead. */
  async delete(actor: StaffActor, id: string): Promise<void> {
    await this.editor.change(
      actor,
      async (tx, log) => {
        const before = await getOne(tx, id);
        const children = await tx.category.count({ where: { parentId: id } });
        if (children > 0) {
          throw conflict('has_children', 'Delete or move its subcategories first', { children });
        }
        if (before.listings.total > 0) {
          throw conflict('has_listings', 'It has listings. Switch it off instead', {
            listings: before.listings.total,
          });
        }
        await tx.attributeTranslation.deleteMany({
          where: { entityId: { in: await labelledIds(tx, { categoryId: id }) } },
        });
        await tx.category.delete({ where: { id } });
        await log({
          action: AUDIT_ACTIONS.categoryDeleted,
          entity: 'category',
          entityId: id,
          diff: {
            before: { ...before, listings: 0, attributes: before.attributes.map((a) => a.key) },
          },
        });
      },
      this.publish,
    );
  }

  /** `ids`: all categories with this parent, in the new order. */
  async order(actor: StaffActor, { parentId, ids }: OrderCategoriesBody): Promise<void> {
    await this.editor.change(
      actor,
      async (tx, log) => {
        const rows = await tx.category.findMany({
          where: { parentId },
          orderBy: [{ sortOrder: 'asc' }, { slug: 'asc' }],
          select: { id: true },
        });
        const before = rows.map((row) => row.id);
        checkSameIds(before, ids);
        for (const [index, id] of ids.entries()) {
          await tx.category.update({ where: { id }, data: { sortOrder: index * 10 } });
        }
        await log({
          action: AUDIT_ACTIONS.categoriesReordered,
          entity: 'category',
          entityId: parentId,
          diff: { before, after: ids },
        });
      },
      this.publish,
    );
  }
}

/** A list from a page that is no longer current must not undo somebody else's change. */
export function checkSameIds(current: readonly string[], ids: readonly string[]): void {
  const known = new Set(current);
  if (known.size !== ids.length || !ids.every((id) => known.has(id))) {
    throw conflict('outdated', 'The list has changed. Load it again');
  }
}

/** Attributes and their options: everything with a label. */
export async function labelledIds(
  tx: Tx,
  where: { categoryId: string } | { id: string },
): Promise<string[]> {
  const rows = await tx.categoryAttribute.findMany({
    where,
    select: { id: true, options: { select: { id: true } } },
  });
  return rows.flatMap((row) => [row.id, ...row.options.map((option) => option.id)]);
}

async function getOne(tx: Tx, id: string): Promise<AdminCategory> {
  const [category] = await readCategories(tx, id);
  if (!category) throw notFound('Category');
  return category;
}

async function nextPosition(tx: Tx, parentId: string | null): Promise<number> {
  const { _max } = await tx.category.aggregate({ where: { parentId }, _max: { sortOrder: true } });
  return _max.sortOrder === null ? 0 : _max.sortOrder + 10;
}

const readTree = (tx: Tx): Promise<Node[]> =>
  tx.category.findMany({ select: { id: true, parentId: true } });

/** `movedId`: the category that goes there; null for a new one. */
async function checkParent(tx: Tx, parentId: string | null, movedId: string | null): Promise<void> {
  const tree = await readTree(tx);
  const problem = parentProblem(tree, parentId, movedId);
  if (problem === 'unknown') throw invalid('parentId', 'is not a category');
  if (problem === 'cycle') throw conflict('cycle', 'A category cannot be inside itself');
  if (problem === 'too_deep') {
    throw conflict('too_deep', `Categories have at most ${String(MAX_CATEGORY_DEPTH)} levels`);
  }
  if (parentId === null) return;
  // Locked against new listings: creating one needs a shared lock on its category.
  await tx.$queryRaw`SELECT 1 FROM categories WHERE id = ${parentId}::uuid FOR UPDATE`;
  const listings = await tx.listing.count({ where: { categoryId: parentId } });
  if (listings > 0) {
    throw conflict('has_listings', 'A category with listings cannot have subcategories', {
      listings,
    });
  }
}

export function parentProblem(
  tree: readonly Node[],
  parentId: string | null,
  movedId: string | null,
): 'unknown' | 'cycle' | 'too_deep' | null {
  const byId = new Map(tree.map((node) => [node.id, node]));
  let level = 1;
  for (let id = parentId; id !== null; level++) {
    const node = byId.get(id);
    if (!node) return 'unknown';
    if (id === movedId) return 'cycle';
    id = node.parentId;
  }
  const height = (id: string): number =>
    1 + Math.max(0, ...tree.filter((node) => node.parentId === id).map((node) => height(node.id)));
  return level - 1 + (movedId === null ? 1 : height(movedId)) > MAX_CATEGORY_DEPTH
    ? 'too_deep'
    : null;
}

export function subtree(tree: readonly Node[], id: string): string[] {
  return [
    id,
    ...tree.filter((node) => node.parentId === id).flatMap((node) => subtree(tree, node.id)),
  ];
}

/** undefined: do not change it. */
const toBigInt = (value: number | null | undefined) =>
  value === null || value === undefined ? value : BigInt(value);
