/**
 * STUB for Phase 2 (saved-search alerts). Nothing calls it: until then saved
 * searches are only stored.
 *
 * Plan: for each published listing, find the saved searches with `notify` that
 * match it, write one `notification` outbox row per user, and set
 * `last_notified_at` so that nobody gets more than one alert per search and day.
 */
export interface SavedSearchMatcher {
  /** Returns the number of users to be told. */
  matchListing(listingId: string): Promise<number>;
}
