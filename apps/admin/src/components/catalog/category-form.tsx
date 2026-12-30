'use client';

import { useState } from 'react';

import {
  CreateCategoryBodySchema,
  MAX_CATEGORY_DEPTH,
  UpdateCategoryBodySchema,
} from '@celis/contracts';
import type { AdminCategory } from '@celis/contracts';
import { formatMessage } from '@celis/i18n/admin';

import { CategoryIcon, ICON_NAMES } from '@/components/catalog/category-icon';
import { useLocale, useMessages } from '@/components/messages';
import { ConfirmDialog } from '@/components/settings/confirm-dialog';
import {
  CheckField,
  Field,
  fromNames,
  NamesFields,
  NO_NAMES,
  NOTHING_WRONG,
  TextField,
  toNames,
  wrongFields,
  wrongFieldsOf,
} from '@/components/settings/fields';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Select } from '@/components/ui/select';
import { postJson } from '@/lib/post';
import { fromCents, nameIn, toCents, toNumber, toSlug } from '@/lib/settings';
import { useChange } from '@/lib/use-change';

/** Where a category can go: not into itself, and not below the last level. */
function possibleParents(categories: AdminCategory[], own: AdminCategory | undefined) {
  const result: { category: AdminCategory; level: number }[] = [];
  const add = (parentId: string | null, level: number) => {
    if (level >= MAX_CATEGORY_DEPTH) return;
    for (const category of categories) {
      if (category.parentId !== parentId || category === own) continue;
      result.push({ category, level });
      add(category.id, level + 1);
    }
  };
  add(null, 1);
  return result;
}

/** Changes a category, or makes a new one (`category` undefined). */
export function CategoryForm({
  category,
  parentId,
  categories,
  onCreated,
  onAddInside,
  onDeleted,
}: {
  category: AdminCategory | undefined;
  parentId: string | null;
  categories: AdminCategory[];
  onCreated: (id: string) => void;
  onAddInside: () => void;
  onDeleted: () => void;
}) {
  const { catalog, forms } = useMessages();
  const locale = useLocale();
  const { change, isPending } = useChange();
  const [wrong, setWrong] = useState(NOTHING_WRONG);
  const [isDeleting, setIsDeleting] = useState(false);
  const [names, setNames] = useState(category ? toNames(category.names) : NO_NAMES);
  const [fields, setFields] = useState({
    slug: category?.slug ?? '',
    parentId: category?.parentId ?? parentId ?? '',
    icon: category?.icon ?? '',
    ttl: String(category?.listingTtlDays ?? 30),
    reviewAbove: fromCents(category?.reviewAbovePriceMinor ?? null),
    maxPrice: fromCents(category?.maxPriceMinor ?? null),
    requiresReview: category?.requiresReview ?? false,
    isActive: category?.isActive ?? true,
  });
  const set = (changes: Partial<typeof fields>) => {
    setFields((before) => ({ ...before, ...changes }));
  };
  const name = category && nameIn(category.names, locale);
  const canHaveChildren =
    category?.listings.total === 0 &&
    (category.parentId === null ||
      categories.find(({ id }) => id === category.parentId)?.parentId === null);

  const save = () => {
    const input = {
      names: fromNames(names),
      parentId: fields.parentId === '' ? null : fields.parentId,
      icon: fields.icon === '' ? null : fields.icon,
      isActive: fields.isActive,
      requiresReview: fields.requiresReview,
      // Not an amount: the check refuses NaN.
      reviewAbovePriceMinor: toCents(fields.reviewAbove) ?? invalidOrNull(fields.reviewAbove),
      maxPriceMinor: toCents(fields.maxPrice) ?? invalidOrNull(fields.maxPrice),
      listingTtlDays: toNumber(fields.ttl) ?? Number.NaN,
    };
    const body = category
      ? UpdateCategoryBodySchema.safeParse(input)
      : CreateCategoryBodySchema.safeParse({ ...input, slug: fields.slug });
    if (!body.success) {
      setWrong(wrongFields(body.error.issues));
      return;
    }
    setWrong(NOTHING_WRONG);
    change(
      () =>
        postJson(category ? `/api/categories/${category.id}/update` : '/api/categories', body.data),
      {
        done: formatMessage(forms.saved, { name: names.so }),
        onDone: (answer) => {
          if (!category) onCreated((answer as AdminCategory).id);
        },
        onError: ({ details }) => {
          setWrong(wrongFieldsOf(details));
          return false;
        },
      },
    );
  };

  return (
    <Card>
      <h2 className="text-lg font-semibold">{name ?? catalog.newTitle}</h2>
      <form
        noValidate
        aria-label={name ?? catalog.newTitle}
        className="mt-4 space-y-5"
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <NamesFields
          value={names}
          onChange={setNames}
          wrong={wrong}
          path="names"
          onBlur={() => {
            if (!category && fields.slug === '') set({ slug: toSlug(names.en || names.so) });
          }}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          {category ? (
            <p className="space-y-1 text-sm">
              <span className="block font-medium">{forms.slug}</span>
              <code className="block py-2 text-muted-foreground">{category.slug}</code>
            </p>
          ) : (
            <TextField
              label={forms.slug}
              hint={forms.slugHint}
              isWrong={wrong.has('slug')}
              value={fields.slug}
              onChange={(event) => {
                set({ slug: event.target.value });
              }}
            />
          )}
          <Field label={catalog.parent} isWrong={wrong.has('parentId')}>
            {(control) => (
              <Select
                {...control}
                value={fields.parentId}
                onChange={(event) => {
                  set({ parentId: event.target.value });
                }}
              >
                <option value="">{catalog.mainCategory}</option>
                {possibleParents(categories, category).map(({ category: parent, level }) => (
                  <option key={parent.id} value={parent.id}>
                    {'\u00a0\u00a0'.repeat(level - 1) + nameIn(parent.names, locale)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label={catalog.icon} isWrong={wrong.has('icon')}>
            {(control) => (
              <span className="flex items-center gap-3">
                <CategoryIcon name={fields.icon} />
                <Select
                  {...control}
                  value={fields.icon}
                  onChange={(event) => {
                    set({ icon: event.target.value });
                  }}
                >
                  <option value="">{catalog.noIcon}</option>
                  {[...new Set([...(category?.icon ? [category.icon] : []), ...ICON_NAMES])].map(
                    (icon) => (
                      <option key={icon}>{icon}</option>
                    ),
                  )}
                </Select>
              </span>
            )}
          </Field>
          <TextField
            label={catalog.ttl}
            hint={catalog.ttlHint}
            isWrong={wrong.has('listingTtlDays')}
            inputMode="numeric"
            value={fields.ttl}
            onChange={(event) => {
              set({ ttl: event.target.value });
            }}
          />
          <TextField
            label={catalog.maxPrice}
            hint={catalog.maxPriceHint}
            isWrong={wrong.has('maxPriceMinor')}
            inputMode="decimal"
            value={fields.maxPrice}
            onChange={(event) => {
              set({ maxPrice: event.target.value });
            }}
          />
          {fields.requiresReview && (
            <TextField
              label={catalog.reviewAbove}
              hint={catalog.reviewAboveHint}
              isWrong={wrong.has('reviewAbovePriceMinor')}
              inputMode="decimal"
              value={fields.reviewAbove}
              onChange={(event) => {
                set({ reviewAbove: event.target.value });
              }}
            />
          )}
        </div>
        <CheckField
          label={catalog.review}
          checked={fields.requiresReview}
          onChange={(event) => {
            set({ requiresReview: event.target.checked });
          }}
        />
        <CheckField
          label={catalog.active}
          hint={catalog.activeHint}
          checked={fields.isActive}
          onChange={(event) => {
            set({ isActive: event.target.checked });
          }}
        />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={isPending}>
            {forms.save}
          </Button>
          {canHaveChildren && (
            <Button type="button" variant="outline" onClick={onAddInside}>
              {catalog.addInside}
            </Button>
          )}
          {category && (
            <Button
              type="button"
              variant="ghost"
              className="ms-auto text-destructive"
              onClick={() => {
                setIsDeleting(true);
              }}
            >
              {forms.delete}
            </Button>
          )}
        </div>
      </form>
      {isDeleting && category && name && (
        <ConfirmDialog
          title={formatMessage(catalog.deleteTitle, { name })}
          text={catalog.deleteText}
          action={forms.delete}
          isPending={isPending}
          onClose={() => {
            setIsDeleting(false);
          }}
          onConfirm={() => {
            change(() => postJson(`/api/categories/${category.id}/delete`), {
              done: formatMessage(forms.deleted, { name }),
              onDone: onDeleted,
              onError: () => {
                setIsDeleting(false);
                return false;
              },
            });
          }}
        />
      )}
    </Card>
  );
}

const invalidOrNull = (text: string) => (text.trim() === '' ? null : Number.NaN);
