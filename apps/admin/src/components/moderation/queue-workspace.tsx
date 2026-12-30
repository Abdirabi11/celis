'use client';

import { CircleHelpIcon } from 'lucide-react';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { toast } from 'sonner';

import type { ListingDecisionResult, ModerationCase, ModerationQueue } from '@celis/contracts';
import { formatMessage } from '@celis/i18n/admin';

import { errorText, useMessages } from '@/components/messages';
import { StatusBadge, Thumb } from '@/components/moderation/bits';
import { CasePanel, claimedBy } from '@/components/moderation/case-panel';
import type { CaseDecision } from '@/components/moderation/case-panel';
import { Findings } from '@/components/moderation/findings';
import { ShortcutHelp } from '@/components/moderation/shortcut-help';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatAge, formatPrice } from '@/lib/format';
import { getJson } from '@/lib/post';
import { ReviewCache } from '@/lib/review-cache';
import { sendDecision } from '@/lib/send-decision';
import { useNow } from '@/lib/use-now';
import { useShortcuts } from '@/lib/use-shortcuts';
import { cn } from '@/lib/utils';

const POLL_MS = 20_000;
/** Load more while there are still this many, so that nobody has to wait at the end. */
const LOAD_AHEAD = 10;
/** Blueprint §4.6: decide within 30 minutes. */
const SLA_MS = 30 * 60_000;

export interface Names {
  cities: Record<string, string>;
  categories: Record<string, string>;
}

/**
 * The review queue. List and open case live on one page, so that the next case is there the
 * moment one is decided: decisions leave the list at once and come back if the API refuses.
 */
export function QueueWorkspace({
  initial,
  filters,
  names,
  initialCaseId,
  now: serverNow,
}: {
  initial: ModerationQueue;
  /** The filters as a query, e.g. "city=mogadishu". */
  filters: string;
  names: Names;
  initialCaseId: string | null;
  now: number;
}) {
  const messages = useMessages();
  const { queue, review, sources, done } = messages;
  const [cases, setCases] = useState(initial.cases);
  const [total, setTotal] = useState(initial.total);
  const [selectedId, setSelectedId] = useState(initial.cases[0]?.id ?? null);
  const [openId, setOpenId] = useState(initialCaseId);
  const [sellers, setSellers] = useState<Record<string, ListingDecisionResult['seller']>>({});
  const [isHelpOpen, setIsHelpOpen] = useState(false);
  const [reviews] = useState(() => new ReviewCache());
  /** Decided here: a page of the queue that was on its way must not bring them back. */
  const decided = useRef(new Set<string>());
  const isLoading = useRef(false);
  const lastId = useRef(initial.cases.at(-1)?.id);
  const now = useNow(serverNow);

  const openCase = cases.find((item) => item.id === openId);
  const selected = Math.max(
    0,
    cases.findIndex((item) => item.id === selectedId),
  );

  /** The address follows, so that reloading and the back button work. */
  const show = (id: string | null, mode: 'push' | 'replace') => {
    setOpenId(id);
    if (id) setSelectedId(id);
    const params = new URLSearchParams(filters);
    if (id) params.set('case', id);
    const query = params.toString();
    const url = query === '' ? '/queue' : `/queue?${query}`;
    if (mode === 'push') window.history.pushState(null, '', url);
    else window.history.replaceState(null, '', url);
  };
  useEffect(() => {
    const onPopState = () => {
      setOpenId(new URLSearchParams(window.location.search).get('case'));
    };
    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
    };
  }, []);

  const move = (step: 1 | -1) => {
    const next = cases[selected + step];
    if (!next) return;
    if (openCase) show(next.id, 'replace');
    else setSelectedId(next.id);
  };

  const loadMore = async () => {
    if (isLoading.current) return;
    isLoading.current = true;
    try {
      const params = new URLSearchParams(filters);
      if (lastId.current) params.set('cursor', lastId.current);
      const page = (await getJson(`/api/queue?${params.toString()}`)) as ModerationQueue;
      lastId.current = page.cases.at(-1)?.id ?? lastId.current;
      setTotal(page.total);
      setCases((current) => {
        const known = new Set(current.map((item) => item.id));
        const added = page.cases.filter(
          (item) => !known.has(item.id) && !decided.current.has(item.id),
        );
        return [...current, ...added];
      });
    } finally {
      isLoading.current = false;
    }
  };

  const refreshCount = useEffectEvent(async () => {
    if (document.visibilityState === 'hidden') return;
    const answer = (await getJson(`/api/queue/count?${filters}`)) as { total: number };
    setTotal(answer.total);
    if (answer.total > cases.length && cases.length < LOAD_AHEAD) await loadMore();
  });
  useEffect(() => {
    const timer = setInterval(() => {
      // The next round tries again; signing out is up to the proxy.
      refreshCount().catch(() => undefined);
    }, POLL_MS);
    return () => {
      clearInterval(timer);
    };
  }, []);

  // Have the next listing ready.
  const following = openCase && cases[cases.indexOf(openCase) + 1];
  const nextListingId = following?.targetType === 'listing' ? following.targetId : null;
  useEffect(() => {
    if (nextListingId) reviews.load(nextListingId).catch(() => undefined);
  }, [nextListingId, reviews]);

  /** Takes a case off the list and goes on with the one after it. */
  const takeOff = (item: ModerationCase) => {
    decided.current.add(item.id);
    const index = cases.findIndex((other) => other.id === item.id);
    const rest = cases.filter((other) => other.id !== item.id);
    const next = rest[index] ?? rest.at(-1);
    setCases(rest);
    setTotal((count) => Math.max(0, count - 1));
    setSelectedId(next?.id ?? null);
    show(next?.id ?? null, 'replace');
    if (rest.length < LOAD_AHEAD && total - 1 > rest.length) {
      loadMore().catch(() => undefined);
    }
  };
  const putBack = (item: ModerationCase) => {
    decided.current.delete(item.id);
    setTotal((count) => count + 1);
    // IDs are in the order of creation, like the queue.
    setCases((current) =>
      current.some((other) => other.id === item.id)
        ? current
        : [...current, item].sort((a, b) => (a.id < b.id ? -1 : 1)),
    );
  };

  const titleOf = (item: ModerationCase) => {
    const name = item.owner?.displayName ?? review.noName;
    if (item.listing) return item.listing.title;
    return formatMessage(item.targetType === 'media' ? queue.aboutPhoto : queue.aboutUser, {
      name,
    });
  };

  const decide = (item: ModerationCase, decision: CaseDecision) => {
    takeOff(item);
    sendDecision(messages, item.id, titleOf(item), decision).then(
      ({ title, description, seller }) => {
        if (seller) setSellers((current) => ({ ...current, [seller.id]: seller }));
        reviews.forget(item.targetId);
        toast.success(title, { description });
      },
      (error: unknown) => {
        reviews.forget(item.targetId);
        putBack(item);
        toast.error(formatMessage(done.undone, { title: titleOf(item) }), {
          description: errorText(messages, error),
          duration: 15_000,
          action: {
            label: queue.open,
            onClick: () => {
              show(item.id, 'push');
            },
          },
        });
      },
    );
  };

  return (
    <>
      <p
        role="status"
        data-testid="queue-count"
        className="mb-4 text-sm font-medium text-muted-foreground"
      >
        {formatMessage(queue.waiting, { count: total })}
      </p>
      {openCase ? (
        <CasePanel
          key={openCase.id}
          item={openCase}
          position={cases.indexOf(openCase) + 1}
          count={Math.max(total, cases.length)}
          reviews={reviews}
          seller={openCase.owner ? sellers[openCase.owner.id] : undefined}
          onDecide={decide}
          onGone={(item) => {
            toast.info(queue.gone, { description: titleOf(item) });
            takeOff(item);
          }}
          onMove={move}
          onBack={() => {
            show(null, 'push');
          }}
          onHelp={() => {
            setIsHelpOpen(true);
          }}
        />
      ) : cases.length === 0 ? (
        <p className="py-12 text-center text-muted-foreground">
          {filters === '' ? queue.empty : queue.noMatch}
        </p>
      ) : (
        <QueueList
          cases={cases}
          selectedId={cases[selected]?.id ?? null}
          names={names}
          now={now}
          titleOf={titleOf}
          sources={sources}
          onOpen={(id) => {
            show(id, 'push');
          }}
          onMove={move}
          onHelp={() => {
            setIsHelpOpen(true);
          }}
        />
      )}
      {!openCase && total > cases.length && (
        <Button
          variant="outline"
          className="mt-4"
          onClick={() => {
            loadMore().catch((error: unknown) => toast.error(errorText(messages, error)));
          }}
        >
          {queue.loadMore}
        </Button>
      )}
      <ShortcutHelp
        isOpen={isHelpOpen}
        onClose={() => {
          setIsHelpOpen(false);
        }}
      />
    </>
  );
}

function QueueList({
  cases,
  selectedId,
  names,
  now,
  titleOf,
  sources,
  onOpen,
  onMove,
  onHelp,
}: {
  cases: ModerationCase[];
  selectedId: string | null;
  names: Names;
  now: number;
  titleOf: (item: ModerationCase) => string;
  sources: Record<ModerationCase['source'], string>;
  onOpen: (id: string) => void;
  onMove: (step: 1 | -1) => void;
  onHelp: () => void;
}) {
  const { queue, review } = useMessages();
  const selectedRow = useRef<HTMLTableRowElement>(null);
  useEffect(() => {
    selectedRow.current?.scrollIntoView({ block: 'nearest' });
  }, [selectedId]);
  useShortcuts({
    j: () => {
      onMove(1);
    },
    k: () => {
      onMove(-1);
    },
    Enter: () => {
      if (selectedId) onOpen(selectedId);
    },
    '?': onHelp,
  });
  return (
    <div className="overflow-x-auto rounded-lg border bg-card">
      <table className="w-full text-sm">
        <thead className="border-b text-start text-xs text-muted-foreground">
          <tr>
            {[queue.target, queue.source, queue.seller, queue.age, queue.priority].map((label) => (
              <th key={label} scope="col" className="px-4 py-2 text-start font-medium">
                {label}
              </th>
            ))}
            <th scope="col" className="px-2 text-end">
              <Button variant="ghost" size="icon" aria-label={queue.help} onClick={onHelp}>
                <CircleHelpIcon aria-hidden />
              </Button>
            </th>
          </tr>
        </thead>
        <tbody>
          {cases.map((item) => {
            const { listing, owner } = item;
            const isSelected = item.id === selectedId;
            const isLate = now - Date.parse(item.createdAt) > SLA_MS;
            return (
              <tr
                key={item.id}
                ref={isSelected ? selectedRow : undefined}
                aria-current={isSelected ? 'true' : undefined}
                className={cn(
                  'scroll-my-20 border-b last:border-0',
                  isSelected && 'bg-accent shadow-[inset_3px_0_0_var(--primary)]',
                )}
              >
                <td className="min-w-64 px-4 py-3">
                  <div className="flex items-center gap-3">
                    <Thumb src={listing?.image ?? null} />
                    <div className="min-w-0 space-y-1">
                      <button
                        type="button"
                        onClick={() => {
                          onOpen(item.id);
                        }}
                        className="rounded-xs text-start font-medium text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <bdi>{titleOf(item)}</bdi>
                      </button>
                      {listing && (
                        <p className="text-muted-foreground">
                          {formatPrice(listing.priceMinor, listing.currency)} ·{' '}
                          {names.categories[listing.categoryId]} · {names.cities[listing.cityId]}
                        </p>
                      )}
                      {item.claim && <Badge tone="warning">{claimedBy(queue, item.claim)}</Badge>}
                    </div>
                  </div>
                </td>
                <td className="min-w-40 space-y-1 px-4 py-3">
                  <p>{sources[item.source]}</p>
                  <Findings item={item} />
                </td>
                <td className="px-4 py-3">
                  {owner && (
                    <>
                      <p>{owner.displayName ?? review.noName}</p>
                      <p className="text-muted-foreground">
                        {formatMessage(review.trust, { score: owner.trustScore })}
                      </p>
                      {owner.strikes > 0 && (
                        <Badge tone="warning">
                          {formatMessage(review.strikes, { count: owner.strikes })}
                        </Badge>
                      )}
                      {owner.status !== 'active' && <StatusBadge status={owner.status} />}
                    </>
                  )}
                </td>
                <td
                  className={cn(
                    'px-4 py-3 whitespace-nowrap tabular-nums',
                    isLate && 'font-semibold text-destructive',
                  )}
                >
                  {formatAge(item.createdAt, now)}
                </td>
                <td className="px-4 py-3 tabular-nums">{item.priority}</td>
                <td />
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
