'use client';

import { PlusIcon } from 'lucide-react';
import { useState } from 'react';

import type { AdminCategory } from '@celis/contracts';
import { formatMessage } from '@celis/i18n/admin';

import { AttributeList } from '@/components/catalog/attribute-list';
import { CategoryForm } from '@/components/catalog/category-form';
import { CategoryIcon } from '@/components/catalog/category-icon';
import { useLocale, useMessages } from '@/components/messages';
import { MoveButtons, moved } from '@/components/settings/fields';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { postJson } from '@/lib/post';
import { nameIn } from '@/lib/settings';
import { useChange } from '@/lib/use-change';
import { cn } from '@/lib/utils';

type Selection = { id: string } | { newIn: string | null } | null;

/** The tree on one side, the chosen category on the other. */
export function CatalogEditor({ categories }: { categories: AdminCategory[] }) {
  const { catalog } = useMessages();
  const locale = useLocale();
  const [selection, setSelection] = useState<Selection>(null);
  const { change, isPending } = useChange();
  const selected =
    selection && 'id' in selection ? categories.find(({ id }) => id === selection.id) : undefined;
  const isNew = selection !== null && 'newIn' in selection;

  const branch = (parentId: string | null) => {
    const siblings = categories.filter((category) => category.parentId === parentId);
    if (siblings.length === 0) return null;
    return (
      <ul className={cn('space-y-0.5', parentId !== null && 'ms-4 border-s ps-2')}>
        {siblings.map((category, index) => {
          const name = nameIn(category.names, locale);
          return (
            <li key={category.id}>
              <div
                className={cn(
                  'flex items-center rounded-md',
                  category === selected && 'bg-accent text-accent-foreground',
                )}
              >
                <button
                  type="button"
                  aria-current={category === selected}
                  className="flex min-h-9 min-w-0 flex-1 items-center gap-2 rounded-md px-2 text-start text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
                  onClick={() => {
                    setSelection({ id: category.id });
                  }}
                >
                  <CategoryIcon name={category.icon} />
                  <span className="truncate">{name}</span>
                  {!category.isActive && <Badge>{catalog.off}</Badge>}
                  {category.listings.active > 0 && (
                    <span className="ms-auto text-xs whitespace-nowrap text-muted-foreground">
                      {formatMessage(catalog.listings, { count: category.listings.active })}
                    </span>
                  )}
                </button>
                <MoveButtons
                  name={name}
                  index={index}
                  count={siblings.length}
                  isDisabled={isPending}
                  onMove={(to) => {
                    const ids = moved(siblings, index, to).map(({ id }) => id);
                    change(() => postJson('/api/categories/order', { parentId, ids }));
                  }}
                />
              </div>
              {branch(category.id)}
            </li>
          );
        })}
      </ul>
    );
  };

  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(18rem,24rem)_minmax(0,1fr)]">
      <Card className="p-3">
        <nav aria-label={catalog.tree}>{branch(null)}</nav>
        <Button
          variant="outline"
          className="mt-3 w-full"
          onClick={() => {
            setSelection({ newIn: null });
          }}
        >
          <PlusIcon aria-hidden />
          {catalog.add}
        </Button>
      </Card>
      {isNew || selected ? (
        <div className="space-y-6">
          <CategoryForm
            key={selected?.id ?? `new-${isNew ? (selection.newIn ?? '') : ''}`}
            category={selected}
            parentId={isNew ? selection.newIn : null}
            categories={categories}
            onCreated={(id) => {
              setSelection({ id });
            }}
            onAddInside={() => {
              if (selected) setSelection({ newIn: selected.id });
            }}
            onDeleted={() => {
              setSelection(null);
            }}
          />
          {selected && (
            <AttributeList
              key={selected.id}
              category={selected}
              isLeaf={!categories.some(({ parentId }) => parentId === selected.id)}
            />
          )}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">{catalog.choose}</p>
      )}
    </div>
  );
}
