import { useEffect } from 'react';

import type { SellCatalog } from '@celis/selling/catalog';

import { Flow } from '../../selling/flow';
import { Loading, SellGate } from '../../selling/gate';

import type { SellingHost } from '../../selling/host';

/** A new listing, or the one that was begun before. */
export default function Post() {
  return <SellGate>{(host, catalog) => <NewListing host={host} catalog={catalog} />}</SellGate>;
}

function NewListing({ host, catalog }: { host: SellingHost; catalog: SellCatalog }) {
  const draft = host.newDraft();
  useEffect(() => {
    // Also after the last one was published or thrown away.
    if (!draft) host.startNew();
  }, [draft, host]);
  if (!draft) return <Loading />;
  const finish = () => {
    host.finish(draft.key);
  };
  return (
    <Flow
      // Another draft begins with fresh fields.
      key={draft.number}
      draft={draft}
      catalog={catalog}
      onSeen={finish}
      onAnother={finish}
      onDiscarded={finish}
    />
  );
}
