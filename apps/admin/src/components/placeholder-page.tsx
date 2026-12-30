import type { AdminMessages } from '@celis/i18n/admin';

import { Card } from '@/components/ui/card';
import { getMessages } from '@/server/messages';

/** For sections whose tools come in Prompts 15 and 16. */
export async function PlaceholderPage({ section }: { section: keyof AdminMessages['nav'] }) {
  const { nav, placeholder } = await getMessages();
  return (
    <>
      <h1 className="text-2xl font-semibold">{nav[section]}</h1>
      <Card className="mt-6 max-w-lg">
        <h2 className="font-medium">{placeholder.title}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{placeholder.text}</p>
      </Card>
    </>
  );
}
