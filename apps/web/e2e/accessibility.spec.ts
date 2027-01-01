import AxeBuilder from '@axe-core/playwright';

import { LOCALES } from '@celis/i18n';
import type { Locale } from '@celis/i18n';
import { APP_MESSAGES } from '@celis/i18n/app';

import { connect, demoListing } from './database';
import { expect, test } from './fixtures';
import { signUp } from './visitor';

import type { Page } from '@playwright/test';

/** WCAG 2.2 A and AA, and what axe calls good practice. Contrast is one of its rules. */
async function seriousViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  return violations
    .filter(({ impact }) => impact === 'serious' || impact === 'critical')
    .map(({ id, nodes }) => `${id}: ${nodes.map(({ target }) => target.join(' ')).join(', ')}`);
}

/**
 * What is smaller than 44 x 44 pixels (blueprint §1.5). Links inside a sentence are as high as their
 * line, and a box or a photo inside a label or a card counts with what is around it.
 */
const smallTargets = (page: Page) =>
  page.evaluate(() => {
    const MIN = 44;
    return [...document.querySelectorAll('a[href], button, input, select, textarea, summary')]
      .filter((element) => element.checkVisibility({ visibilityProperty: true }))
      .filter((element) => !element.closest('.sr-only'))
      .filter((element) => {
        const around = element.closest('label') ?? element;
        const isInSentence =
          getComputedStyle(element).display === 'inline' &&
          [...(element.parentElement?.childNodes ?? [])].some(
            (node) => node !== element && node.textContent?.trim(),
          );
        // The title of a card: the link covers all of it.
        const cover = getComputedStyle(element, '::after');
        const isCover = cover.position === 'absolute' && cover.content !== 'none';
        const { width, height } = around.getBoundingClientRect();
        return !isInSentence && !isCover && (width < MIN - 0.5 || height < MIN - 0.5);
      })
      .map((element) => element.outerHTML.slice(0, 160));
  });

async function check(page: Page, path: string) {
  await page.goto(path);
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
  expect.soft(await seriousViolations(page), path).toEqual([]);
  expect.soft(await smallTargets(page), path).toEqual([]);
}

for (const locale of LOCALES) {
  test(`${locale}: public pages have no serious violations and large targets`, async ({ page }) => {
    // Many pages, each with a long check.
    test.slow();
    const db = await connect();
    const { id, sellerId } = await demoListing(db, 3);
    await db.end();
    for (const path of [
      '',
      '/search?q=samsung',
      '/mogadishu/mobile-phones',
      `/listing/${id}`,
      `/u/${sellerId}`,
      '/login',
      '/safety',
      '/terms',
    ]) {
      await check(page, `/${locale}${path}`);
    }
    await page.goto(`/${locale}/offline`);
    expect(await seriousViolations(page)).toEqual([]);
  });
}

// One language from left to right, and the one from right to left.
for (const [locale, phone] of [
  ['so', '61 777 0101'],
  ['ar', '61 777 0102'],
] as const satisfies [Locale, string][]) {
  test(`${locale}: pages of an account have none either`, async ({ page }) => {
    test.slow();
    await signUp(page, locale, phone);
    for (const path of ['/account', '/account/profile', '/post', '/me/listings', '/me/favorites']) {
      await check(page, `/${locale}${path}`);
    }
  });
}

test('the focus moves from right to left in Arabic, and down the page', async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 800 });
  await page.goto('/ar');
  const banner = page.getByRole('banner');
  const positions: number[] = [];
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: APP_MESSAGES.ar.common.skip })).toBeFocused();
  for (;;) {
    await page.keyboard.press('Tab');
    const focused = page.locator(':focus');
    if ((await banner.locator(':focus').count()) === 0) break;
    const box = await focused.boundingBox();
    if (!box) throw new Error('The focus is on something invisible');
    positions.push(box.x + box.width);
  }
  // Logo, search box, its button, account, post.
  expect(positions).toHaveLength(5);
  expect(positions).toEqual([...positions].sort((a, b) => b - a));
  await expect(page.getByRole('main').locator(':focus')).toHaveCount(1);
});

test('the filters can be opened and closed with the keyboard, and the focus returns', async ({
  page,
}) => {
  await page.goto('/ar/search');
  const open = page.getByRole('button', { name: APP_MESSAGES.ar.search.filters }).first();
  await open.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('combobox').first()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(open).toBeFocused();
});
