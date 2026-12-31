// Listings to look at: for the e2e tests and measurements of the website (staff-env.mjs --listings).
// The same ones every time, so that tests can count them.
import { randomBytes } from 'node:crypto';

/** [category, title, US dollars, condition, attributes]. Number i of the list is kind i % 8. */
const KINDS = [
  ['smartphones', 'Samsung Galaxy A14', 95, 'good', { brand: 'samsung', storage_gb: '128' }],
  ['smartphones', 'Tecno Spark 10 cusub', 80, 'new', { brand: 'tecno', storage_gb: '64' }],
  ['furniture', 'Miis alwaax ah oo adag', 60, 'good', {}],
  ['laptops', 'Laptop Dell Latitude 7490', 210, 'like_new', { brand: 'dell', ram_gb: '16' }],
  ['kitchen', 'Kettle, works very well', 12.5, 'fair', {}],
  ['smartphones', 'iPhone 12 aad u fiican', 260, 'like_new', { brand: 'apple', storage_gb: '128' }],
  ['books', 'رواية عربية بحالة جيدة', 4, 'good', { language: 'ar' }],
  ['clothes', 'Dirac cusub, midab buluug ah', 0, 'new', { gender: 'women', type: 'dress' }],
];
const BLURHASHES = [
  'LEHV6nWB2yk8pyo0adR*.7kCMdnj',
  'LGF5]+Yk^6#M@-5c,1J5@[or[Q6.',
  'L6PZfSi_.AyE_3t7t7R**0o#DgR4',
  'LKO2?U%2Tw=w]~RBVZRi};RPxuwH',
];

let last = Date.now() - 86_400_000;
/** UUIDv7, one millisecond apart: in the order of creation, like the API's. */
function newId() {
  const time = (last++).toString(16).padStart(12, '0');
  const random = randomBytes(10).toString('hex');
  return `${time.slice(0, 8)}-${time.slice(8)}-7${random.slice(0, 3)}-a${random.slice(3, 6)}-${random.slice(6, 18)}`;
}

/**
 * Adds `count` listings online, each 7 minutes older than the one before. Every sixth is in
 * Hargeisa, the others are spread over the districts of Mogadishu. The search index does not know
 * them yet.
 */
export async function addDemoListings(client, count) {
  const seller = newId();
  await client.query(
    `INSERT INTO users (id, display_name, status, trust_score, updated_at)
     VALUES ($1, 'Demo Seller', 'active', 60, now())`,
    [seller],
  );
  await client.query(
    `INSERT INTO user_identities (id, user_id, type, value_normalized, verified_at, is_primary, updated_at)
     VALUES ($1, $2, 'phone', '+252617000001', now(), true, now())`,
    [newId(), seller],
  );
  const rows = Array.from({ length: count }, (_, i) => {
    const [category, title, price, condition, attributes] = KINDS[i % KINDS.length];
    return {
      id: newId(),
      media: newId(),
      media2: newId(),
      seller,
      category,
      city: i % 6 === 5 ? 'hargeisa' : 'mogadishu',
      district: i,
      title: `${title} ${String(i + 1)}`,
      price: Math.round(price * 100) + (price === 0 ? 0 : (i % 5) * 100),
      condition,
      attributes,
      minutes: i * 7 + 2,
      blurhash: BLURHASHES[i % BLURHASHES.length],
    };
  });
  const json = JSON.stringify(rows);
  const from = `json_to_recordset($1::json) AS r(id uuid, media uuid, media2 uuid, seller uuid, category text,
    city text, district int, title text, price bigint, condition text, attributes jsonb,
    minutes int, blurhash text)`;
  await client.query(
    `INSERT INTO listings (id, seller_id, category_id, city_id, district_id, title, description,
       price_minor, is_free, is_negotiable, condition, attributes, status, published_at, expires_at, updated_at)
     SELECT r.id, r.seller, category.id, city.id, district.id, r.title,
       'Xaalad fiican, wax yar baa la isticmaalay. Solid and clean, used for one year.',
       r.price, r.price = 0, r.price > 10000, r.condition::"ListingCondition", r.attributes, 'active',
       now() - r.minutes * interval '1 minute', now() + interval '20 days',
       now() - r.minutes * interval '1 minute'
     FROM ${from}
     JOIN categories category ON category.slug = r.category
     JOIN cities city ON city.slug = r.city
     JOIN LATERAL (
       SELECT id FROM districts WHERE city_id = city.id ORDER BY slug
       LIMIT 1 OFFSET r.district % (SELECT count(*) FROM districts WHERE city_id = city.id)
     ) district ON true`,
    [json],
  );
  await client.query(
    `INSERT INTO media (id, owner_id, kind, storage_key_original, status, blurhash, variants, updated_at)
     SELECT photo.id, r.seller, 'listing', 'demo/' || photo.id, 'ready', r.blurhash,
       (SELECT jsonb_object_agg(name, jsonb_build_object(
          'key', 'demo/' || photo.id || '/' || name || '.webp', 'w', size, 'h', size, 'bytes', bytes))
        FROM (VALUES ('thumb', 200, 8000), ('card', 400, 25000), ('full', 1080, 120000),
          ('fullAvif', 1080, 80000)) variant(name, size, bytes)), now()
     FROM ${from}, unnest(ARRAY[r.media, r.media2]) photo(id)`,
    [json],
  );
  await client.query(
    `INSERT INTO listing_media (listing_id, media_id, position, updated_at)
     SELECT r.id, photo.id, photo.nr - 1, now()
     FROM ${from}, unnest(ARRAY[r.media, r.media2]) WITH ORDINALITY photo(id, nr)`,
    [json],
  );
}
