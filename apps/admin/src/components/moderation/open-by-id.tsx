'use client';

import { useRouter } from 'next/navigation';
import { useId, useState } from 'react';

import { useMessages } from '@/components/messages';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

const UUID = /[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}/i;

/** Until the API can search: opens a profile or listing by its ID or a copied address. */
export function OpenById({ section }: { section: 'users' | 'listings' }) {
  const { user, queue } = useMessages();
  const router = useRouter();
  const id = useId();
  const [isInvalid, setIsInvalid] = useState(false);
  return (
    <Card className="max-w-lg">
      <h2 className="font-medium">
        {section === 'users' ? user.openTitle : user.openListingTitle}
      </h2>
      <form
        className="mt-3 space-y-2"
        onSubmit={(event) => {
          event.preventDefault();
          const text = new FormData(event.currentTarget).get('id');
          const found = typeof text === 'string' ? UUID.exec(text)?.[0] : undefined;
          setIsInvalid(!found);
          if (found) router.push(`/${section}/${found.toLowerCase()}`);
        }}
      >
        <Label htmlFor={id}>{user.idLabel}</Label>
        <div className="flex gap-2">
          <Input id={id} name="id" autoComplete="off" aria-invalid={isInvalid} />
          <Button type="submit">{queue.open}</Button>
        </div>
        {isInvalid && (
          <p role="alert" className="text-sm text-destructive">
            {user.idInvalid}
          </p>
        )}
      </form>
    </Card>
  );
}
