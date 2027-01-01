import { LOCALES } from '@celis/i18n';
import { APP_MESSAGES } from '@celis/i18n/app';

import { connect, demoListing } from './database';
import { expect, test } from './fixtures';
import { signUp } from './visitor';

import type { Page } from '@playwright/test';

/** Until the service worker has a copy of this address. */
const waitForCopy = (page: Page, path: string) =>
  expect
    .poll(() => page.evaluate(async (url) => Boolean(await caches.match(url)), path), {
      timeout: 30_000,
    })
    .toBe(true);

for (const locale of LOCALES) {
  test(`${locale}: can be installed`, async ({ page, request }) => {
    await page.goto(`/${locale}`);
    const href = await page.locator('link[rel="manifest"]').getAttribute('href');
    const response = await request.get(href ?? '');
    expect(response.headers()['content-type']).toContain('application/manifest+json');
    const manifest = (await response.json()) as {
      name: string;
      lang: string;
      dir: string;
      start_url: string;
      icons: { src: string; sizes: string }[];
    };
    expect(manifest).toMatchObject({
      name: `Celis: ${APP_MESSAGES[locale].home.title}`,
      lang: locale,
      dir: locale === 'ar' ? 'rtl' : 'ltr',
      start_url: `/${locale}`,
    });
    for (const { src, sizes } of manifest.icons) {
      const size = await page.evaluate(async (url) => {
        const image = new Image();
        image.src = url;
        await image.decode();
        return `${String(image.naturalWidth)}x${String(image.naturalHeight)}`;
      }, src);
      expect(size, src).toBe(sizes);
    }
    // What Chrome itself has against installing it.
    const cdp = await page.context().newCDPSession(page);
    const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
    // Test browsers are private windows.
    expect(installabilityErrors.filter(({ errorId }) => errorId !== 'in-incognito')).toEqual([]);
  });
}

test('opens without internet what was seen before, and says so for the rest', async ({
  page,
  context,
}) => {
  await page.goto('/en');
  const cards = page.getByTestId('feed').getByRole('listitem');
  const title = await cards.first().getByRole('heading').innerText();
  await waitForCopy(page, '/en');
  await waitForCopy(page, '/en/offline');
  await page.goto('/en/search?q=samsung');
  await waitForCopy(page, '/en/search?q=samsung');

  await context.setOffline(true);
  await page.goto('/en');
  await expect(cards.first()).toContainText(title);
  // Styles and scripts are there too.
  await expect(page.getByText(APP_MESSAGES.en.common.offline)).toBeVisible();
  await page.goto('/en/search?q=samsung');
  await expect(cards.first()).toBeVisible();

  // By a link: Next.js first asks for a part of the page, then for all of it.
  await page.getByRole('link', { name: APP_MESSAGES.en.nav.safety }).click();
  await expect(page.getByText(APP_MESSAGES.en.pwa.offlineText)).toBeVisible();
  await expect(page).toHaveURL(/\/en\/safety$/);

  await context.setOffline(false);
  await page.getByRole('link', { name: APP_MESSAGES.en.common.retry }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(APP_MESSAGES.en.nav.safety);
});

test('saved listings open without internet, and are gone after signing out', async ({
  page,
  context,
}) => {
  const { actions, favorites, account, pwa } = APP_MESSAGES.en;
  const db = await connect();
  const { id, title } = await demoListing(db, 5);
  await db.end();
  await signUp(page, 'en', '61 777 0201');
  await page.goto('/en/me/favorites');
  await expect(page.getByText(favorites.emptyTitle)).toBeVisible();
  await page.goto(`/en/listing/${id}`);
  const saved = page.waitForResponse((response) => response.url().endsWith('/favorite'));
  await page.getByRole('button', { name: actions.favorite, exact: true }).click();
  expect((await saved).ok()).toBe(true);
  await page.goto('/en/me/favorites');
  await expect(page.getByTestId('favorites')).toContainText(title);
  // The worker takes over during the first page; this one it has seen.
  await page.reload();
  await waitForCopy(page, '/en/me/favorites');

  await context.setOffline(true);
  await page.goto('/en/me/favorites');
  await expect(page.getByTestId('favorites')).toContainText(title);
  await context.setOffline(false);

  await page.goto('/en/account');
  await page.getByRole('button', { name: account.logout }).click();
  await expect(page).toHaveURL(/\/en$/);
  await context.setOffline(true);
  await page.goto('/en/me/favorites');
  await expect(page.getByText(pwa.offlineText)).toBeVisible();
  await expect(page.getByText(title)).toBeHidden();
});

test('offers the home screen at the second visit, and not again after "not now"', async ({
  page,
}) => {
  const { installTitle, later } = APP_MESSAGES.en.pwa;
  /** Test browsers never make the offer themselves. */
  const offer = () =>
    page.evaluate(() =>
      window.dispatchEvent(new Event('beforeinstallprompt', { cancelable: true })),
    );
  const prompt = page.getByRole('region', { name: installTitle });
  await page.goto('/en', { waitUntil: 'networkidle' });
  await offer();
  await expect(prompt).toBeHidden();

  // An hour later.
  await page.evaluate(() => {
    localStorage.setItem('celis_visits', `1 ${String(Date.now() - 3600_000)}`);
  });
  await page.goto('/en/safety', { waitUntil: 'networkidle' });
  await offer();
  await expect(prompt).toBeVisible();
  await prompt.getByRole('button', { name: later }).click();
  await expect(prompt).toBeHidden();
  await page.goto('/en', { waitUntil: 'networkidle' });
  await offer();
  await expect(prompt).toBeHidden();
});

test('caching: shared pages for a while, files with a hash for ever', async ({ request }) => {
  const cacheControl = async (path: string) => (await request.get(path)).headers()['cache-control'];
  expect(await cacheControl('/so')).toBe('private, no-cache');
  expect(await cacheControl('/so/search')).toBe('private, no-cache');
  expect(await cacheControl('/so/mogadishu/mobile-phones')).toMatch(/^s-maxage=300, stale-while/);
  expect(await cacheControl('/so/safety')).toMatch(/^s-maxage=3600, stale-while/);
  expect(await cacheControl('/so/login')).not.toContain('public');
  expect(await cacheControl('/sw.js')).toBe('no-cache');
  expect(await cacheControl('/icons/icon-192.png')).toBe('public, max-age=604800');
  const html = await request.get('/so', { headers: { 'accept-encoding': 'gzip' } });
  expect(html.headers()['content-encoding']).toBe('gzip');
  const styles = /\/_next\/static\/[^"]+\.css/.exec(await html.text())?.[0] ?? '';
  const file = await request.get(styles, { headers: { 'accept-encoding': 'gzip' } });
  expect(file.headers()['cache-control']).toBe('public, max-age=31536000, immutable');
  expect(file.headers()['content-encoding']).toBe('gzip');
});
