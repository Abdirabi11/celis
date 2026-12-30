import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';

import pg from 'pg';

/** Test data and checks, straight in the throwaway database of apps/api/scripts/staff-env.mjs. */
export async function connect(): Promise<pg.Client> {
  const client = new pg.Client({
    connectionString: readFileSync(`${process.env.E2E_MESSAGES ?? ''}.db`, 'utf8'),
  });
  await client.connect();
  return client;
}

let last = Date.now() - 3_600_000;
/** UUIDv7, one millisecond apart: in the order of creation, like the API's. */
export function newId(): string {
  const time = (last++).toString(16).padStart(12, '0');
  const random = randomBytes(10).toString('hex');
  return `${time.slice(0, 8)}-${time.slice(8)}-7${random.slice(0, 3)}-a${random.slice(3, 6)}-${random.slice(6, 18)}`;
}

export async function addSeller(db: pg.Client, name: string): Promise<string> {
  const id = newId();
  await db.query(
    `INSERT INTO users (id, display_name, status, locale, updated_at)
     VALUES ($1, $2, 'active', 'en', now())`,
    [id, name],
  );
  return id;
}

export interface SeededListing {
  listingId: string;
  caseId: string;
  title: string;
}

/** A listing with a photo that waits for a decision. */
export async function addPendingListing(
  db: pg.Client,
  sellerId: string,
  title: string,
): Promise<SeededListing> {
  const [listingId, mediaId, caseId] = [newId(), newId(), newId()];
  const size = { w: 800, h: 600, bytes: 100 };
  const variants = Object.fromEntries(
    ['thumb', 'card', 'full', 'fullAvif'].map((name) => [
      name,
      { key: `media/${mediaId}/${name}.png`, ...size },
    ]),
  );
  await db.query(
    `INSERT INTO listings
       (id, seller_id, category_id, city_id, title, description, price_minor, condition, status, updated_at)
     SELECT $1, $2,
       (SELECT id FROM categories c WHERE is_active
          AND NOT EXISTS (SELECT FROM categories child WHERE child.parent_id = c.id)
        ORDER BY slug LIMIT 1),
       (SELECT id FROM cities WHERE slug = 'mogadishu'),
       $3, 'Works well, sold because I have a new one.', 15000, 'good', 'pending_review', now()`,
    [listingId, sellerId, title],
  );
  await db.query(
    `INSERT INTO media (id, owner_id, kind, storage_key_original, status, variants, updated_at)
     VALUES ($1, $2, 'listing', $3, 'ready', $4, now())`,
    [mediaId, sellerId, `uploads/${mediaId}`, variants],
  );
  await db.query(
    `INSERT INTO listing_media (listing_id, media_id, position, updated_at) VALUES ($1, $2, 0, now())`,
    [listingId, mediaId],
  );
  await db.query(
    `INSERT INTO moderation_cases (id, target_type, target_id, source, priority, details, updated_at)
     VALUES ($1, 'listing', $2, 'new_user', 50, '{"reasons":["new_seller"]}', now())`,
    [caseId, listingId],
  );
  return { listingId, caseId, title };
}

/** An appeal against the rejection of a listing by `moderatorId`. */
export async function addAppeal(
  db: pg.Client,
  sellerId: string,
  moderatorId: string,
  title: string,
): Promise<void> {
  const { listingId, caseId } = await addPendingListing(db, sellerId, title);
  const [decisionId, appealCaseId] = [newId(), newId()];
  await db.query(`UPDATE listings SET status = 'rejected' WHERE id = $1`, [listingId]);
  await db.query(
    `UPDATE moderation_cases SET decision = 'reject', decision_reason_code = 'duplicate',
       decided_at = now(), decided_by = $2 WHERE id = $1`,
    [caseId, moderatorId],
  );
  await db.query(
    `INSERT INTO listing_status_history (id, listing_id, from_status, to_status, actor_id, updated_at)
     VALUES ($1, $2, 'pending_review', 'rejected', $3, now())`,
    [decisionId, listingId, moderatorId],
  );
  await db.query(
    `INSERT INTO moderation_cases (id, target_type, target_id, source, priority, details, updated_at)
     VALUES ($1, 'listing', $2, 'appeal', 60, '{}', now())`,
    [appealCaseId, listingId],
  );
  await db.query(
    `INSERT INTO appeals (id, user_id, target_type, target_id, message, decision_ref, appealed_case_id, case_id, updated_at)
     VALUES ($1, $2, 'listing', $3, 'It is a different phone.', $4, $5, $6, now())`,
    [newId(), sellerId, listingId, decisionId, caseId, appealCaseId],
  );
}

export async function userId(db: pg.Client, name: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>('SELECT id FROM users WHERE display_name = $1', [
    name,
  ]);
  const [user] = rows;
  if (!user) throw new Error(`No user ${name}`);
  return user.id;
}

/** Somebody reports a profile. Returns the report and its case. */
export async function addUserReport(
  db: pg.Client,
  reporterId: string,
  reportedId: string,
): Promise<{ reportId: string; caseId: string }> {
  const [caseId, reportId] = [newId(), newId()];
  await db.query(
    `INSERT INTO moderation_cases (id, target_type, target_id, source, priority, details, updated_at)
     VALUES ($1, 'user', $2, 'report', 70, '{"reports":{"scam":1}}', now())`,
    [caseId, reportedId],
  );
  await db.query(
    `INSERT INTO reports (id, reporter_id, target_type, target_id, reason, case_id, updated_at)
     VALUES ($1, $2, 'user', $3, 'scam', $4, now())`,
    [reportId, reporterId, reportedId, caseId],
  );
  return { reportId, caseId };
}
