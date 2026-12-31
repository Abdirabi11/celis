import { ListingCard } from '@/components/browse/listing-card';
import type { Card } from '@/lib/card';

/** One row of cards to swipe through. */
export function CardStrip({
  title,
  cards,
  showPhoto,
}: {
  title: string;
  cards: Card[];
  showPhoto: string;
}) {
  if (cards.length === 0) return null;
  return (
    <section aria-label={title} data-testid="similar">
      <h2 className="text-lg font-semibold">{title}</h2>
      <ul className="-mx-4 mt-3 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 pb-2">
        {cards.map((card) => (
          <li key={card.id} className="w-40 shrink-0 snap-start sm:w-48">
            <ListingCard card={card} showPhoto={showPhoto} />
          </li>
        ))}
      </ul>
    </section>
  );
}
