import { getJson } from '@/lib/post';
import type { ReviewView } from '@/lib/review';

const FRESH_MS = 30_000;

/** Listings for review. The next one is loaded ahead, so that it is there at once. */
export class ReviewCache {
  private readonly entries = new Map<string, { view: Promise<ReviewView>; at: number }>();

  load(listingId: string): Promise<ReviewView> {
    const known = this.entries.get(listingId);
    // Older ones are loaded again: the seller may have changed the listing.
    if (known && Date.now() - known.at < FRESH_MS) return known.view;
    const view = getJson(`/api/listings/${listingId}/review`) as Promise<ReviewView>;
    this.entries.set(listingId, { view, at: Date.now() });
    view.catch(() => this.entries.delete(listingId));
    return view;
  }

  forget(listingId: string): void {
    this.entries.delete(listingId);
  }
}
