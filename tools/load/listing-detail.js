// One listing with its photos and seller.
//   k6 run tools/load/listing-detail.js
import { check } from 'k6';
import http from 'k6/http';

import { BASE_URL, getJson, MEASURED, options as steady, pick, visitor } from './lib.js';

export const options = steady(80);

/** 1,000 different listings, so that not everything comes from one database page. */
export function setup() {
  const ids = [];
  let cursor = '';
  while (ids.length < 1000) {
    const page = getJson(`/v1/listings?limit=50${cursor}`);
    ids.push(...page.listings.map(({ id }) => id));
    if (!page.nextCursor) break;
    cursor = `&cursor=${encodeURIComponent(page.nextCursor)}`;
  }
  return ids;
}

export default function (ids) {
  const id = pick(ids);
  const response = http.get(`${BASE_URL}/v1/listings/${id}`, {
    headers: visitor(),
    tags: { ...MEASURED, name: 'GET /v1/listings/{id}' },
  });
  check(response, {
    'the right listing': (r) => r.status === 200 && r.json('id') === id,
  });
}
