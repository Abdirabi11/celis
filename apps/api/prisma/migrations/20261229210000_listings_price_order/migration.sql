-- Search by price while Meilisearch is down (modules/search/query/postgres-search.ts):
-- cheapest first, and read backwards for the most expensive first.
CREATE INDEX "listings_active_price_idx" ON "listings" ("price_minor", "id") WHERE "status" = 'active';
