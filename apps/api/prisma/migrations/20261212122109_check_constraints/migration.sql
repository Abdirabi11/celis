-- Hand-written: CHECK constraints that Prisma's schema language cannot express.
-- Prisma ignores CHECK constraints when diffing, so these never show up as drift.
-- Constraint names follow <table>_<rule>_check. Tests: test/db/migrations.e2e.test.ts.

-- Money is never negative (blueprint §3.3). 0 is allowed for "free / giveaway" (§4.2).
ALTER TABLE "listings"   ADD CONSTRAINT "listings_price_minor_nonneg_check"   CHECK ("price_minor" >= 0);
ALTER TABLE "messages"   ADD CONSTRAINT "messages_offer_amount_nonneg_check"  CHECK ("offer_amount_minor" IS NULL OR "offer_amount_minor" >= 0);
ALTER TABLE "products"   ADD CONSTRAINT "products_price_minor_nonneg_check"   CHECK ("price_minor" >= 0);
ALTER TABLE "orders"     ADD CONSTRAINT "orders_amount_minor_nonneg_check"    CHECK ("amount_minor" >= 0);
ALTER TABLE "categories" ADD CONSTRAINT "categories_max_price_nonneg_check"   CHECK ("max_price_minor" IS NULL OR "max_price_minor" >= 0);
ALTER TABLE "categories" ADD CONSTRAINT "categories_review_price_nonneg_check" CHECK ("review_above_price_minor" IS NULL OR "review_above_price_minor" >= 0);

-- Currency codes are 3 upper-case letters (ISO 4217).
ALTER TABLE "listings" ADD CONSTRAINT "listings_currency_format_check" CHECK ("currency" ~ '^[A-Z]{3}$');
ALTER TABLE "products" ADD CONSTRAINT "products_currency_format_check" CHECK ("currency" ~ '^[A-Z]{3}$');
ALTER TABLE "orders"   ADD CONSTRAINT "orders_currency_format_check"   CHECK ("currency" ~ '^[A-Z]{3}$');

-- Ratings are 1–5 (blueprint §3.3).
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_rating_range_check" CHECK ("rating" BETWEEN 1 AND 5);

-- Trust score: starts at 50 (§4.5). Range 0–100 is an assumption, confirm in Prompt 10.
ALTER TABLE "users" ADD CONSTRAINT "users_trust_score_range_check" CHECK ("trust_score" BETWEEN 0 AND 100);

-- Counters and sizes.
ALTER TABLE "listings"      ADD CONSTRAINT "listings_counters_nonneg_check"   CHECK ("view_count" >= 0 AND "favorite_count" >= 0);
ALTER TABLE "listing_views" ADD CONSTRAINT "listing_views_count_nonneg_check" CHECK ("count" >= 0);
ALTER TABLE "otp_requests"  ADD CONSTRAINT "otp_requests_attempts_nonneg_check" CHECK ("attempts" >= 0);
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_unread_nonneg_check" CHECK ("buyer_unread" >= 0 AND "seller_unread" >= 0);
-- 1–10 photos per listing (§4.2) → positions 0–9.
ALTER TABLE "listing_media" ADD CONSTRAINT "listing_media_position_range_check" CHECK ("position" BETWEEN 0 AND 9);
ALTER TABLE "categories"    ADD CONSTRAINT "categories_ttl_positive_check"     CHECK ("listing_ttl_days" > 0);
ALTER TABLE "products"      ADD CONSTRAINT "products_duration_positive_check"  CHECK ("duration_days" > 0);

-- Structural sanity.
ALTER TABLE "categories"         ADD CONSTRAINT "categories_not_own_parent_check"  CHECK ("parent_id" IS NULL OR "parent_id" <> "id");
ALTER TABLE "blocks"             ADD CONSTRAINT "blocks_not_self_check"            CHECK ("blocker_id" <> "blocked_id");
ALTER TABLE "listing_promotions" ADD CONSTRAINT "listing_promotions_window_check"  CHECK ("ends_at" > "starts_at");
