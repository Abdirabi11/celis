import { LOCALES } from '@celis/i18n';
import { APP_MESSAGES } from '@celis/i18n/app';

import { expect, test } from './fixtures';
import { collectProblems } from './visitor';

test.describe('the language', () => {
  test.use({ locale: 'fr-FR' });
  test('is Somali unless the browser or the visitor says otherwise', async ({ page, browser }) => {
    await page.goto('/');
    await expect(page).toHaveURL(/\/so$/);
    await expect(page.locator('html')).toHaveAttribute('lang', 'so');
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');

    const arabic = await browser.newContext({ locale: 'ar-SO' });
    const other = await arabic.newPage();
    await other.goto('/');
    await expect(other).toHaveURL(/\/ar$/);
    await arabic.close();

    // The switch keeps the page, and is remembered.
    await page.goto('/so/safety');
    await page.getByRole('link', { name: 'English' }).click();
    await expect(page).toHaveURL(/\/en\/safety$/);
    await page.goto('/');
    await expect(page).toHaveURL(/\/en$/);
  });
});

for (const locale of LOCALES) {
  test(`${locale}: all public pages, without errors or sideways scrolling`, async ({ page }) => {
    const problems = collectProblems(page);
    for (const path of ['', '/search?q=x', '/post', '/terms', '/privacy', '/safety', '/login']) {
      const response = await page.goto(`/${locale}${path}`);
      expect(response?.status(), path).toBe(200);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, path).toBe(0);
    }
    for (const path of ['/terms', '/privacy']) {
      await page.goto(`/${locale}${path}`);
      await expect(page.getByText(APP_MESSAGES[locale].legal.draftNotice)).toBeVisible();
    }
    expect(problems).toEqual([]);
    const response = await page.goto(`/${locale}/no/such/page`);
    expect(response?.status()).toBe(404);
    await expect(page.getByText(APP_MESSAGES[locale].errors.notFoundTitle)).toBeVisible();
  });
}

test('Arabic is mirrored', async ({ page }) => {
  const middle = async (name: string) => {
    const box = await page.getByRole('banner').getByRole('link', { name }).boundingBox();
    if (!box) throw new Error(`No ${name}`);
    return box.x + box.width / 2;
  };
  const width = 1000;
  await page.setViewportSize({ width, height: 700 });
  await page.goto('/so');
  const [logo, post] = [await middle('Celis'), await middle(APP_MESSAGES.so.nav.post)];
  expect(logo).toBeLessThan(width / 4);
  expect(post).toBeGreaterThan((width * 3) / 4);
  await page.goto('/ar');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  expect(await middle('Celis')).toBeCloseTo(width - logo, 0);
  expect(await middle(APP_MESSAGES.ar.nav.post)).toBeGreaterThan(0);
  expect(await middle(APP_MESSAGES.ar.nav.post)).toBeLessThan(width / 4);
  // Empty too: the hint starts on the right, away from the button.
  await expect(page.getByRole('searchbox')).toHaveCSS('direction', 'rtl');
  await page.evaluate(() => document.fonts.ready);
  await expect(page.getByRole('banner')).toHaveScreenshot('header-ar-wide.png');
});

test('Arabic is mirrored on phones', async ({ page }) => {
  await page.goto('/ar');
  await page.evaluate(() => document.fonts.ready);
  await expect(page.getByRole('banner')).toHaveScreenshot('header-ar.png');
  await expect(page.getByRole('navigation', { name: APP_MESSAGES.ar.nav.main })).toHaveScreenshot(
    'bottom-nav-ar.png',
  );
});

test('fonts: at most 80 KB, and the Arabic one only for Arabic', async ({ page }) => {
  const sizes = async (path: string) => {
    await page.goto(path, { waitUntil: 'networkidle' });
    return page.evaluate(() => {
      const fonts = performance
        .getEntriesByType('resource')
        .filter(({ name }) => name.endsWith('.woff2')) as PerformanceResourceTiming[];
      // By file: a slow browser lists one twice, the second time from its own cache.
      return [...new Map(fonts.map((font) => [font.name, font.decodedBodySize])).values()];
    });
  };
  expect(await sizes('/so')).toHaveLength(1);
  const both = await sizes('/ar');
  expect(both).toHaveLength(2);
  expect(both.every((size) => size > 0)).toBe(true);
  expect(both.reduce((sum, size) => sum + size, 0)).toBeLessThan(80 * 1024);
});

test('says when the internet is gone', async ({ page, context }) => {
  await page.goto('/en', { waitUntil: 'networkidle' });
  await context.setOffline(true);
  await expect(page.getByText(APP_MESSAGES.en.common.offline)).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByText(APP_MESSAGES.en.common.offline)).toBeHidden();
});

test.describe('before any script has loaded', () => {
  test.use({ javaScriptEnabled: false });
  test('the search box and the links work', async ({ page }) => {
    await page.goto('/en');
    await page.getByRole('searchbox').fill('laptop');
    await page.getByRole('searchbox').press('Enter');
    await expect(page).toHaveURL(/\/en\/search\?q=laptop$/);
    await page.getByRole('link', { name: 'Safety tips' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Safety tips');
  });
});

test('tells phones which apps may open our links', async ({ request }) => {
  for (const [file, empty] of [
    ['assetlinks.json', []],
    ['apple-app-site-association', { applinks: { details: [] } }],
  ] as const) {
    const response = await request.get(`/.well-known/${file}`);
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('application/json');
    expect(await response.json()).toEqual(empty);
  }
});
