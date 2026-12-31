import { LOCALES } from '@celis/i18n';
import { APP_MESSAGES } from '@celis/i18n/app';

import { expect, test } from './fixtures';
import { collectProblems } from './visitor';

import type { Page } from '@playwright/test';

// 120 demo listings (apps/api/scripts/demo-listings.mjs): number i is kind i % 8, and every sixth is
// in Hargeisa. Kinds 0, 1 and 5 are smartphones: Samsung, Tecno, Apple.
const IN_MOGADISHU = 100;
const texts = APP_MESSAGES.en;

const cards = (page: Page) => page.getByTestId('feed').getByRole('listitem');
const total = (page: Page) => page.getByTestId('total');
const openFilters = async (page: Page) => {
  await page.getByRole('button', { name: /^Filters/ }).click();
  await expect(page.getByRole('button', { name: texts.search.apply })).toBeVisible();
};
/** The filters in the address. */
const parameters = (page: Page) => Object.fromEntries(new URL(page.url()).searchParams);

test('home: another city, remembered', async ({ page }) => {
  const problems = collectProblems(page);
  await page.goto('/en');
  await expect(page.getByRole('heading', { name: 'Recent in Mogadishu' })).toBeVisible();
  await expect(cards(page).first()).toContainText('Samsung Galaxy A14 1');
  await expect(cards(page).first()).toContainText('$95');
  await expect(cards(page).first()).toContainText('minutes ago');

  await page.waitForLoadState('networkidle');
  await page.getByLabel(texts.home.city).last().selectOption({ label: 'Hargeisa' });
  await expect(page.getByRole('heading', { name: 'Recent in Hargeisa' })).toBeVisible();
  await expect(cards(page).first()).toContainText('iPhone 12 aad u fiican 6');
  await page.goto('/ar');
  await expect(page.getByRole('heading', { level: 2 }).first()).toContainText('هرجيسا');
  expect(problems).toEqual([]);
});

test('home: more listings while scrolling, each once, then a button', async ({ page }) => {
  await page.goto('/en');
  await expect(cards(page)).toHaveCount(20);
  // Four pages by itself, the last one on request.
  for (const count of [40, 60, 80]) {
    await cards(page).last().scrollIntoViewIfNeeded();
    await page.mouse.wheel(0, 3_000);
    await expect.poll(() => cards(page).count()).toBeGreaterThanOrEqual(count);
  }
  await expect(cards(page)).toHaveCount(80);
  await page.getByRole('button', { name: texts.browse.more }).click();
  await expect(cards(page)).toHaveCount(IN_MOGADISHU);
  await expect(page.getByRole('button', { name: texts.browse.more })).toBeHidden();
  const links = await cards(page)
    .getByRole('link')
    .evaluateAll((all) => all.map((link) => link.getAttribute('href')));
  expect(new Set(links).size).toBe(IN_MOGADISHU);
});

test('search: words, filters, order and pages, all in the address', async ({ page }) => {
  const problems = collectProblems(page);
  await page.goto('/en');
  await page.getByRole('searchbox').fill('samsung');
  await page.getByRole('searchbox').press('Enter');
  await expect(total(page)).toHaveText('15 results');

  // Categories with their numbers; then the attributes of the category.
  await page.goto('/en/search');
  await expect(total(page)).toHaveText('120 results');
  await page.getByRole('link', { name: /^Mobile Phones 45$/ }).click();
  await expect(total(page)).toHaveText('45 results');
  await openFilters(page);
  await expect(page.getByRole('checkbox', { name: /^Samsung 15$/ })).toBeVisible();
  await page.getByRole('checkbox', { name: /^Samsung/ }).check();
  await page.getByRole('checkbox', { name: /^Tecno/ }).check();
  await page.getByRole('spinbutton', { name: texts.search.priceMax }).fill('97.50');
  await page.getByLabel(texts.search.sort).selectOption({ label: texts.sorts.price_desc });
  await page.getByRole('button', { name: texts.search.apply }).click();
  await expect(page.getByRole('button', { name: 'Filters (3)' })).toBeVisible();
  expect(parameters(page)).toEqual({
    category: 'mobile-phones',
    price_max: '97.5',
    'attrs[brand]': 'samsung,tecno',
    sort: 'price_desc',
  });
  const prices = async () =>
    (await cards(page).getByText(/^\$/).allTextContents()).map((text) => Number(text.slice(1)));
  const found = await prices();
  expect(found.length).toBeGreaterThan(0);
  expect(found).toEqual([...found].sort((a, b) => b - a));
  expect(Math.max(...found)).toBeLessThanOrEqual(97.5);

  // The address alone brings everything back, also into the form.
  const before = await total(page).textContent();
  await page.goto(page.url());
  await expect(total(page)).toHaveText(before ?? '');
  await openFilters(page);
  await expect(page.getByRole('checkbox', { name: /^Tecno/ })).toBeChecked();
  await expect(page.getByRole('spinbutton', { name: texts.search.priceMax })).toHaveValue('97.5');
  // No iPhone is that cheap.
  await expect(page.getByRole('checkbox', { name: /^Apple/ })).toHaveCount(0);
  await page.getByRole('button', { name: texts.search.close }).click();

  // Taking one away, and back.
  await page.getByRole('link', { name: 'Remove: Tecno' }).click();
  await expect(page).toHaveURL(/brand%5D=samsung&/);
  await openFilters(page);
  // Still a choice, next to the chosen brand.
  await expect(page.getByRole('checkbox', { name: /^Tecno/ })).not.toBeChecked();
  await page.getByRole('button', { name: texts.search.close }).click();
  await page.goBack();
  await expect(page.getByRole('link', { name: 'Remove: Tecno' })).toBeVisible();
  // Another language, the same search.
  await page.getByRole('link', { name: 'العربية' }).click();
  await expect(page).toHaveURL(/\/ar\/search\?category=mobile-phones&.*brand/);
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await page.getByRole('link', { name: 'English' }).click();
  await page.getByRole('link', { name: texts.search.clear }).click();
  await expect(total(page)).toHaveText('45 results');

  // Pages of a filtered search.
  await expect(cards(page)).toHaveCount(20);
  await page.mouse.wheel(0, 6_000);
  await expect.poll(() => cards(page).count()).toBeGreaterThanOrEqual(40);
  expect(problems).toEqual([]);
});

test('search: the districts of a city', async ({ page }) => {
  await page.goto('/en/search?category=books');
  await openFilters(page);
  await expect(page.getByLabel(texts.search.district)).toBeHidden();
  await page.getByLabel(texts.search.city).last().selectOption('mogadishu');
  // The sheet stays open.
  const districts = page.getByLabel(texts.search.district);
  await expect(districts).toBeVisible();
  const filled = await districts.locator('option', { hasText: '(' }).first().getAttribute('value');
  await districts.selectOption(filled);
  await page.getByRole('button', { name: texts.search.apply }).click();
  await expect(page).toHaveURL(new RegExp(`city=mogadishu&district=${filled ?? '-'}$`));
  await expect(cards(page).first()).toBeVisible();
});

test('search: nothing found, and old addresses still work', async ({ page }) => {
  await page.goto('/en/search?q=zzzzqqqq');
  await expect(page.getByRole('heading', { name: texts.search.emptyTitle })).toBeVisible();
  const response = await page.goto('/en/search?category=gone&attrs[brand]=x&city=nowhere');
  expect(response?.status()).toBe(200);
  await expect(total(page)).toHaveText('120 results');
});

for (const locale of LOCALES) {
  test(`${locale}: the page of a city and category for search engines`, async ({
    page,
    baseURL,
  }) => {
    const path = '/mogadishu/mobile-phones';
    const problems = collectProblems(page);
    const response = await page.goto(`/${locale}${path}`);
    expect(response?.status()).toBe(200);
    const site = baseURL ?? '';
    await expect(page.locator('link[rel=canonical]')).toHaveAttribute(
      'href',
      `${site}/${locale}${path}`,
    );
    const languages = await page
      .locator('link[rel=alternate][hreflang]')
      .evaluateAll((links) =>
        links.map((link) => [link.getAttribute('hreflang'), link.getAttribute('href')]),
      );
    expect(Object.fromEntries(languages)).toEqual({
      so: `${site}/so${path}`,
      en: `${site}/en${path}`,
      ar: `${site}/ar${path}`,
      'x-default': `${site}${path}`,
    });
    await expect(page.locator('meta[name=robots]')).toHaveCount(0);
    const heading = (await page.getByRole('heading', { level: 1 }).textContent()) ?? '-';
    await expect(page).toHaveTitle(`${heading} · Celis`);
    const description = page.locator('meta[name=description]');
    await expect(description).toHaveAttribute('content', /WhatsApp/);

    const json = await page.locator('script[type="application/ld+json"]').textContent();
    const graph = (JSON.parse(json ?? '') as { '@graph': Record<string, unknown[]>[] })['@graph'];
    expect(graph[0]).toMatchObject({
      '@type': 'BreadcrumbList',
      itemListElement: [{ item: `${site}/${locale}` }, { item: `${site}/${locale}${path}` }],
    });
    expect(graph[1]?.itemListElement).toHaveLength(await cards(page).count());
    expect(graph[1]?.itemListElement?.[0]).toHaveProperty(
      'url',
      expect.stringContaining(`${site}/${locale}/listings/`),
    );
    expect(problems).toEqual([]);
  });
}

test('pages without listings stay out of search engines; unknown ones do not exist', async ({
  page,
}) => {
  await page.goto('/en/garowe/books');
  await expect(page.getByRole('heading', { name: texts.landing.emptyTitle })).toBeVisible();
  await expect(page.locator('meta[name=robots]')).toHaveAttribute('content', /noindex/);
  expect((await page.goto('/en/mogadishu/spaceships'))?.status()).toBe(404);
  expect((await page.goto('/en/atlantis/books'))?.status()).toBe(404);
});

test('sitemap and robots', async ({ request, baseURL }) => {
  const read = async (path: string) => {
    const response = await request.get(path);
    expect(response.status(), path).toBe(200);
    return response.text();
  };
  const site = baseURL ?? '';
  const robots = await read('/robots.txt');
  expect(robots).toContain(`Sitemap: ${site}/sitemap.xml`);
  expect(robots).toContain('Disallow: /en/search');

  const files = [...(await read('/sitemap.xml')).matchAll(/<loc>(.*?)<\/loc>/g)].map(([, url]) =>
    (url ?? '').replace(site, ''),
  );
  expect(files).toEqual(['/sitemaps/places.xml', '/sitemaps/listings-0.xml']);
  const places = await read('/sitemaps/places.xml');
  for (const path of ['/so', '/en/mogadishu/mobile-phones', '/ar/hargeisa/smartphones']) {
    expect(places).toContain(`<loc>${site}${path}</loc>`);
  }
  // Nothing is for sale there.
  expect(places).not.toContain('garowe');
  const listings = await read('/sitemaps/listings-0.xml');
  expect(listings.match(/<url>/g)).toHaveLength(120 * LOCALES.length);
  expect((await request.get('/sitemaps/listings-1.xml')).status()).toBe(404);
});

test('low-data mode: photos only when tapped, remembered', async ({ page }) => {
  const photos: string[] = [];
  page.on('request', (request) => {
    if (request.url().startsWith('http://media.test/')) photos.push(request.url());
  });
  await page.goto('/en', { waitUntil: 'networkidle' });
  expect(photos.length).toBeGreaterThan(0);
  await page.getByRole('switch', { name: texts.browse.lowData }).check();

  photos.length = 0;
  await page.goto('/en/mogadishu/mobile-phones', { waitUntil: 'networkidle' });
  await expect(page.getByRole('switch')).toBeChecked();
  expect(photos).toEqual([]);
  await expect(cards(page).first().locator('[style*="data:image/png"]')).toBeVisible();

  await cards(page).first().getByRole('button', { name: texts.browse.showPhoto }).click();
  await expect(cards(page).first().locator('img')).toBeVisible();
  await expect.poll(() => photos.length).toBe(1);
  await expect(page).toHaveURL(/mobile-phones$/);

  await page.getByRole('switch').uncheck();
  await expect.poll(() => photos.length).toBeGreaterThan(1);
});

test.describe('before any script has loaded', () => {
  test.use({ javaScriptEnabled: false });
  test('filters, pages and the city work', async ({ page }) => {
    await page.goto('/en/search?category=smartphones');
    await openFilters(page);
    await page.getByRole('checkbox', { name: /^Samsung/ }).check();
    await page.getByRole('button', { name: texts.search.apply }).click();
    await expect(total(page)).toHaveText('15 results');

    await page.goto('/en');
    await page.getByRole('combobox', { name: texts.home.city }).selectOption('hargeisa');
    await page.getByRole('button', { name: texts.home.chooseCity }).click();
    await expect(page.getByRole('heading', { name: 'Recent in Hargeisa' })).toBeVisible();

    await page.goto('/en/mogadishu/mobile-phones');
    const first = await cards(page).first().textContent();
    await page.getByRole('link', { name: texts.browse.more }).click();
    await expect(page).toHaveURL(/\/en\/search\?category=mobile-phones&city=mogadishu&cursor=/);
    await expect(cards(page).first()).not.toHaveText(first ?? '');
  });
});
