import { readFileSync } from 'node:fs';

import pg from 'pg';

/** Straight in the throwaway database of apps/api/scripts/staff-env.mjs. */
export async function connect(): Promise<pg.Client> {
  const client = new pg.Client({
    connectionString: readFileSync(`${process.env.E2E_MESSAGES ?? ''}.db`, 'utf8'),
  });
  await client.connect();
  return client;
}

export interface DemoListing {
  id: string;
  title: string;
  sellerId: string;
}

/** Number `number` of the demo listings, as it is in its title: from 1. */
export async function demoListing(db: pg.Client, number: number): Promise<DemoListing> {
  const { rows } = await db.query<DemoListing>(
    `SELECT id, title, seller_id AS "sellerId" FROM listings WHERE title LIKE $1`,
    [`% ${String(number)}`],
  );
  const [listing] = rows;
  if (!listing) throw new Error(`No demo listing ${String(number)}`);
  return listing;
}
