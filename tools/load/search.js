// The search feed as the apps use it: first pages, filters, words, next pages.
//   k6 run tools/load/search.js
import { check } from 'k6';
import http from 'k6/http';

import { BASE_URL, getJson, MEASURED, options as steady, pick, visitor } from './lib.js';

export const options = steady(150);

const WORDS = ['miis', 'kursi', 'samsung', 'iphone 12', 'toyota', 'laptop', 'samsnug', 'طاولة'];

export function setup() {
  const leaves = (nodes) =>
    nodes.flatMap((node) => (node.children.length > 0 ? leaves(node.children) : [node.slug]));
  const { nextCursor } = getJson('/v1/listings?city=mogadishu&limit=20');
  return { categories: leaves(getJson('/v1/categories').categories), nextCursor };
}

export default function ({ categories, nextCursor }) {
  const query = pick([
    () => 'city=mogadishu',
    () => `city=mogadishu&category=${pick(categories)}`,
    () => `city=mogadishu&q=${encodeURIComponent(pick(WORDS))}`,
    () => `q=${encodeURIComponent(pick(WORDS))}&price_max=${pick([5000, 50000])}&sort=price_asc`,
    () => `category=${pick(categories)}&condition=good&facets=1`,
    () => `city=mogadishu&cursor=${encodeURIComponent(nextCursor)}`,
  ])();
  const response = http.get(`${BASE_URL}/v1/listings?limit=20&${query}`, {
    headers: visitor(),
    tags: { ...MEASURED, name: 'GET /v1/listings' },
  });
  check(response, {
    'status 200': (r) => r.status === 200,
    'answered by Meilisearch': (r) => r.status === 200 && r.json('degraded') === false,
  });
}
