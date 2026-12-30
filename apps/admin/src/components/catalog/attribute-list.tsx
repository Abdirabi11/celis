'use client';

import { PencilIcon, PlusIcon, Trash2Icon } from 'lucide-react';
import { useState } from 'react';

import type { AdminAttribute, AdminCategory, AttributeUsage } from '@celis/contracts';
import { formatMessage } from '@celis/i18n/admin';

import { AttributeDialog } from '@/components/catalog/attribute-dialog';
import { UsageWarning } from '@/components/catalog/usage-warning';
import { useLocale, useMessages } from '@/components/messages';
import { ConfirmDialog } from '@/components/settings/confirm-dialog';
import { MoveButtons, moved } from '@/components/settings/fields';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { postJson } from '@/lib/post';
import { nameIn } from '@/lib/settings';
import { useChange } from '@/lib/use-change';

/** The fields that a category adds to the posting form. */
export function AttributeList({ category, isLeaf }: { category: AdminCategory; isLeaf: boolean }) {
  const { attributes: texts, attributeTypes, forms } = useMessages();
  const locale = useLocale();
  const { change, isPending } = useChange();
  const [editing, setEditing] = useState<AdminAttribute | 'new' | null>(null);
  const [deleting, setDeleting] = useState<AdminAttribute | null>(null);
  const { attributes } = category;

  return (
    <Card>
      <h2 className="text-lg font-semibold">{texts.title}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{isLeaf ? texts.hint : texts.leafOnly}</p>
      {attributes.length === 0 && <p className="mt-4 text-sm">{texts.empty}</p>}
      <ul aria-label={texts.title} className="my-4 divide-y">
        {attributes.map((attribute, index) => {
          const name = nameIn(attribute.labels, locale);
          return (
            <li key={attribute.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
              <span className="font-medium">{name}</span>
              <code className="text-xs text-muted-foreground">{attribute.key}</code>
              <Badge>{attributeTypes[attribute.type]}</Badge>
              {attribute.required && <Badge tone="warning">{texts.required}</Badge>}
              {attribute.filterable && <Badge tone="good">{texts.filterable}</Badge>}
              <span className="ms-auto flex">
                <MoveButtons
                  name={name}
                  index={index}
                  count={attributes.length}
                  isDisabled={isPending}
                  onMove={(to) => {
                    const ids = moved(attributes, index, to).map(({ id }) => id);
                    change(() =>
                      postJson(`/api/categories/${category.id}/attributes/order`, { ids }),
                    );
                  }}
                />
                {(
                  [
                    [`${forms.edit}: ${name}`, setEditing, PencilIcon],
                    [`${forms.delete}: ${name}`, setDeleting, Trash2Icon],
                  ] as const
                ).map(([label, open, Icon]) => (
                  <Button
                    key={label}
                    variant="ghost"
                    size="icon"
                    className="size-8"
                    aria-label={label}
                    onClick={() => {
                      open(attribute);
                    }}
                  >
                    <Icon aria-hidden />
                  </Button>
                ))}
              </span>
            </li>
          );
        })}
      </ul>
      <Button
        variant="outline"
        onClick={() => {
          setEditing('new');
        }}
      >
        <PlusIcon aria-hidden />
        {texts.add}
      </Button>
      {editing && (
        <AttributeDialog
          categoryId={category.id}
          attribute={editing === 'new' ? undefined : editing}
          onClose={() => {
            setEditing(null);
          }}
        />
      )}
      {deleting && (
        <DeleteDialog
          attribute={deleting}
          onClose={() => {
            setDeleting(null);
          }}
        />
      )}
    </Card>
  );
}

function DeleteDialog({ attribute, onClose }: { attribute: AdminAttribute; onClose: () => void }) {
  const { attributes: texts, forms } = useMessages();
  const { change, isPending } = useChange();
  const [usage, setUsage] = useState<AttributeUsage | null>(null);
  const name = nameIn(attribute.labels, useLocale());
  return (
    <ConfirmDialog
      title={formatMessage(texts.deleteTitle, { name })}
      text={texts.deleteText}
      action={usage ? texts.removeAnyway : forms.delete}
      isPending={isPending}
      onClose={onClose}
      onConfirm={() => {
        change(
          () =>
            postJson(`/api/attributes/${attribute.id}/delete`, {
              acknowledged: usage ? 'true' : 'false',
            }),
          {
            done: formatMessage(forms.deleted, { name }),
            onDone: onClose,
            onError: ({ code, details }) => {
              if (code === 'ATTRIBUTE_IN_USE') {
                setUsage(details as AttributeUsage);
                return true;
              }
              onClose();
              return false;
            },
          },
        );
      }}
    >
      {usage && <UsageWarning usage={usage} />}
    </ConfirmDialog>
  );
}
