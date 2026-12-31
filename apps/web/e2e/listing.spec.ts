import { safetyTips } from '@celis/i18n';
import { APP_MESSAGES } from '@celis/i18n/app';

import { connect, demoListing } from './database';
import { expect, test } from './fixtures';
import { collectProblems, signUp, signUpHere } from './visitor';

import type { DemoListing } from './database';
import type { Page } from '@playwright/test';
import type pg from 'pg';

// The last of the demo listings: the tests of the feed look at the first ones. What a test changes
// here it puts back, since those tests count them.
const texts = APP_MESSAGES.en;
const { listing: words, actions } = texts;

let db: pg.Client;
let phone: DemoListing;
test.beforeAll(async () => {
  db = await connect();
  phone = await demoListing(db, 113); // Samsung, in Mogadishu
});
test.afterAll(async () => {
  await db.end();
});
const pathOf = ({ id }: DemoListing, locale = 'en') => `/${locale}/listing/${id}`;
/** With another status for as long as `look` takes. */
async function whileItIs(change: string, listing: DemoListing, look: () => Promise<void>) {
  await db.query(`UPDATE listings SET ${change} WHERE id = $1`, [listing.id]);
  try {
    await look();
  } finally {
    await db.query(
      `UPDATE listings SET status = 'active', sold_at = NULL, seller_id = $2 WHERE id = $1`,
      [listing.id, listing.sellerId],
    );
  }
}
const meta = (page: Page, name: string) =>
  page.locator(`head meta[property="${name}"], head meta[name="${name}"]`).getAttribute('content');
/** wa.me must not be asked in tests. */
const catchWhatsapp = (page: Page) =>
  page
    .context()
    .route('https://wa.me/**', (route) =>
      route.fulfill({ contentType: 'text/html', body: '<h1>WhatsApp</h1>' }),
    );

test('anonymous, sign in, tips, number, WhatsApp', async ({ page }) => {
  const problems = collectProblems(page);
  await catchWhatsapp(page);
  await page.goto(pathOf(phone));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(phone.title);
  await expect(page.locator('a[href^="tel:"]')).toHaveCount(0);
  await page.getByRole('link', { name: actions.call }).click();

  await signUpHere(page, 'en', '612340001');
  // Back on the listing, which now knows the visitor.
  await expect(page).toHaveURL(new RegExp(`/en/listing/${phone.id}`));
  await expect(page.locator('a[href^="tel:"]')).toHaveCount(0);
  await page.getByRole('button', { name: actions.call }).click();
  const dialog = page.getByRole('dialog', { name: actions.tipsTitle });
  for (const { text } of safetyTips('en')) await expect(dialog).toContainText(text);
  await dialog.getByRole('button', { name: actions.tipsAccept }).click();
  const number = page.locator('a[href^="tel:"]');
  await expect(number).toHaveAttribute('href', 'tel:+252617000001');
  await expect(number).toContainText('61 700 0001');

  // Tips once per session; then the chat with a finished message.
  await page.getByRole('button', { name: actions.whatsapp }).click();
  await expect(page.getByRole('heading', { name: 'WhatsApp' })).toBeVisible();
  const chat = new URL(page.url());
  expect(chat.pathname).toBe('/252617000001');
  expect(chat.searchParams.get('text')).toContain(phone.title);
  // 400: a new account has to accept the terms first.
  expect(problems.filter((text) => !text.includes('status of 400'))).toEqual([]);
});

test('save, report, block', async ({ page }) => {
  await signUp(page, 'en', '612340002');
  await page.goto(pathOf(phone));
  await page.getByRole('button', { name: actions.favorite, exact: true }).click();
  const saved = page.getByRole('button', { name: actions.favorited });
  await expect(saved).toHaveAttribute('aria-pressed', 'true');
  await expect
    .poll(async () => {
      const { rows } = await db.query('SELECT 1 FROM favorites WHERE listing_id = $1', [phone.id]);
      return rows.length;
    })
    .toBe(1);
  await page.reload();
  await expect(saved).toBeVisible();

  await page.getByRole('button', { name: actions.report }).click();
  const dialog = page.getByRole('dialog', { name: actions.reportTitle });
  await dialog.getByRole('button', { name: actions.reportSend }).click();
  await expect(dialog.getByRole('alert')).toHaveText(actions.reasonNeeded);
  await dialog.getByRole('radio', { name: actions.reasons.scam }).check();
  await dialog.getByRole('textbox').fill('Asks for EVC first');
  await dialog.getByRole('button', { name: actions.reportSend }).click();
  await expect(page.getByText(actions.reportDone)).toBeVisible();
  const { rows } = await db.query(
    'SELECT reason, details, target_type FROM reports WHERE target_id = $1',
    [phone.id],
  );
  expect(rows).toEqual([{ reason: 'scam', details: 'Asks for EVC first', target_type: 'listing' }]);

  await page.getByRole('button', { name: actions.block }).click();
  const question = page.getByRole('dialog', { name: actions.blockTitle });
  await question.getByRole('button', { name: actions.block }).click();
  await expect(page.getByText(actions.blocked)).toBeVisible();
  await expect(page.getByRole('button', { name: actions.call })).toHaveCount(0);
  await page.getByRole('button', { name: actions.unblock }).click();
  await expect(page.getByRole('button', { name: actions.call })).toBeVisible();
});

test('photos: arrow keys and buttons, the other way round in Arabic', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  for (const [locale, forward] of [
    ['en', 'ArrowRight'],
    ['ar', 'ArrowLeft'],
  ] as const) {
    const { listing } = APP_MESSAGES[locale];
    await page.goto(pathOf(phone, locale), { waitUntil: 'networkidle' });
    const gallery = page.getByRole('region', { name: listing.photos });
    await expect(gallery.getByText('1 / 2')).toBeVisible();
    await gallery.getByRole('list').focus();
    await page.keyboard.press(forward);
    await expect(gallery.getByText('2 / 2')).toBeVisible();
    await expect(gallery.getByRole('button', { name: listing.next })).toBeDisabled();
    await gallery.getByRole('button', { name: listing.previous }).click();
    await expect(gallery.getByText('1 / 2')).toBeVisible();
    const photo = gallery.getByRole('img').first();
    await expect(photo).toHaveAttribute('srcset', /card\.webp 400w, .*full\.webp 1080w$/);
  }
});

test('sharing copies the link where there is no share sheet', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.addInitScript(() => {
    Reflect.deleteProperty(Navigator.prototype, 'share');
  });
  await page.goto(pathOf(phone), { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: actions.share }).click();
  await expect(page.getByText(actions.copied)).toBeVisible();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(link).toBe(await page.locator('link[rel=canonical]').getAttribute('href'));
});

test('sold: a banner, and no way to contact', async ({ page }) => {
  await whileItIs(`status = 'sold', sold_at = now()`, phone, async () => {
    const response = await page.goto(pathOf(phone));
    expect(response?.status()).toBe(200);
    await expect(page.getByRole('note')).toContainText(words.soldText);
    for (const name of [actions.call, actions.whatsapp]) {
      await expect(page.getByRole('link', { name })).toHaveCount(0);
      await expect(page.getByRole('button', { name })).toHaveCount(0);
    }
    const json = await page.locator('script[type="application/ld+json"]').textContent();
    expect(json).toContain('SoldOut');
  });
});

test('gone for good: status 410 with similar listings', async ({ page }) => {
  for (const status of ['expired', 'removed']) {
    await whileItIs(`status = '${status}'`, phone, async () => {
      const response = await page.goto(pathOf(phone));
      expect(response?.status()).toBe(410);
      await expect(page.getByRole('heading', { name: words.goneTitle })).toBeVisible();
      // Next.js adds one of its own.
      await expect(page.locator('meta[name=robots]').first()).toHaveAttribute('content', /noindex/);
      await expect(page.getByTestId('similar').getByRole('listitem').first()).toBeVisible();
      await expect(page.getByText(phone.title, { exact: true })).toHaveCount(0);
    });
  }
  const unknown = await page.goto('/en/listing/0193b3c4-5e6f-7a8b-9c0d-1e2f3a4b5c6d');
  expect(unknown?.status()).toBe(404);
  expect((await page.goto('/en/listing/nonsense'))?.status()).toBe(404);
});

test('waiting for review: only for its seller', async ({ page, browser, baseURL }) => {
  await signUp(page, 'en', '612340003');
  const { rows } = await db.query<{ user_id: string }>(
    `SELECT user_id FROM user_identities WHERE value_normalized = '+252612340003'`,
  );
  const change = `status = 'pending_review', seller_id = '${rows[0]?.user_id ?? ''}'`;
  await whileItIs(change, phone, async () => {
    expect((await page.goto(pathOf(phone)))?.status()).toBe(200);
    await expect(page.getByRole('note')).toContainText(words.pending);
    await expect(page.getByRole('button', { name: actions.call })).toHaveCount(0);
    await expect(page.locator('meta[name=robots]')).toHaveAttribute('content', /noindex/);
    const stranger = await browser.newContext({ baseURL: baseURL ?? '' });
    expect((await stranger.request.get(pathOf(phone))).status()).toBe(404);
    await stranger.close();
  });
});

test('WhatsApp finds a picture, a title and a description', async ({ browser, baseURL }) => {
  const context = await browser.newContext({
    baseURL: baseURL ?? '',
    userAgent: 'WhatsApp/2.23.20.0',
    javaScriptEnabled: false,
  });
  const page = await context.newPage();
  await page.goto(pathOf(phone));
  expect(await meta(page, 'og:title')).toBe(`${phone.title} – $97`);
  expect(await meta(page, 'og:image')).toMatch(/^http:\/\/media\.test\/.*\/card\.webp$/);
  expect(await meta(page, 'og:image:width')).toBe('400');
  expect(await meta(page, 'og:description')).toContain('Mogadishu');
  expect(await meta(page, 'twitter:card')).toBe('summary_large_image');
  const canonical = await page.locator('head link[rel=canonical]').getAttribute('href');
  expect(canonical).toBe(`${baseURL ?? ''}/en/listing/${phone.id}-samsung-galaxy-a14-113`);
  expect(await meta(page, 'og:url')).toBe(canonical);
  await context.close();
});

test('everything to read is there without JavaScript, in every language', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({ baseURL: baseURL ?? '', javaScriptEnabled: false });
  const page = await context.newPage();
  for (const locale of ['so', 'en', 'ar'] as const) {
    const { listing, actions: own, seller } = APP_MESSAGES[locale];
    await page.goto(pathOf(phone, locale));
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(phone.title);
    const main = page.getByRole('main');
    await expect(main).toContainText(locale === 'ar' ? '97' : '$97');
    await expect(main).toContainText('Xaalad fiican');
    await expect(main).toContainText('Demo Seller');
    await expect(main).toContainText(seller.phone_verified);
    await expect(page.getByRole('table')).toContainText('Samsung');
    await expect(page.getByRole('cell', { name: '128 GB', exact: true })).toBeVisible();
    await expect(page.getByRole('region', { name: listing.photos }).getByRole('img')).toHaveCount(
      2,
    );
    await expect(page.getByTestId('similar').getByRole('listitem').first()).toBeVisible();
    // Signing in is a plain link that leads back here.
    const contact = page.getByRole('link', { name: own.call });
    await expect(contact).toHaveAttribute('href', new RegExp(`^/${locale}/login\\?next=.*listing`));
  }
  await context.close();
});

test('the page of the seller', async ({ page }) => {
  const problems = collectProblems(page);
  await page.goto(pathOf(phone));
  await page.getByRole('link', { name: texts.seller.seeAll }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Demo Seller');
  await expect(page.getByText('120 listings online')).toBeVisible();
  const first = await page.getByRole('article').first().textContent();
  await page.getByRole('link', { name: texts.browse.more }).click();
  await expect(page).toHaveURL(/cursor=/);
  await expect(page.getByRole('article')).toHaveCount(20);
  await expect(page.getByRole('article').first()).not.toHaveText(first ?? '');
  expect((await page.goto('/en/u/nobody'))?.status()).toBe(404);
  expect(problems.filter((text) => !text.includes('404'))).toEqual([]);
});
