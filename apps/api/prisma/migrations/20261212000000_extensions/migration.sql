-- Hand-written: Prisma does not manage PostgreSQL extensions here.
-- pg_trgm powers the trigram index on listings.title (created in the init migration)
-- and the Postgres fallback search (blueprint §2.4, Prompt 9).
CREATE EXTENSION IF NOT EXISTS pg_trgm;
