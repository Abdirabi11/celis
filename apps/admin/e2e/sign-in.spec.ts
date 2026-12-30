import { expect, test } from '@playwright/test';

import {
  ADMIN,
  collectProblems,
  emailLink,
  enterPhone,
  menu,
  MODERATOR,
  NOT_STAFF,
  SENIOR,
  signInFirstTime,
  totp,
} from './staff';

import type { Page } from '@playwright/test';

const EVERYONE = ['Dashboard', 'Queue', 'Listings', 'Users', 'Reports', 'Appeals'];

test('visitors see only the sign-in page', async ({ page, request }) => {
  await page.goto('/catalog?x=1');
  await expect(page).toHaveURL('/login?next=%2Fcatalog%3Fx%3D1');
  await expect(page.getByRole('heading', { name: 'Staff sign-in' })).toBeVisible();

  const headers = (await request.get('/login')).headers();
  expect(headers['content-security-policy']).toMatch(/script-src 'self' 'nonce-[^']+'/);
  expect(headers['x-robots-tag']).toContain('noindex');
  expect(headers['x-frame-options']).toBe('DENY');
  expect(headers['cache-control']).toContain('no-store');
});

test('an admin signs in with a phone code and an authenticator app', async ({ page, browser }) => {
  const problems = collectProblems(page);
  const seen = collectBodies(page);
  await page.goto('/audit-log');
  const secret = await signInFirstTime(page, ADMIN.phone);

  await test.step('lands on the page asked for, with the full menu', async () => {
    await expect(page).toHaveURL('/audit-log');
    await expect(menu(page)).toHaveText([
      ...EVERYONE,
      'Catalog',
      'Locations',
      'Banned terms',
      'Audit log',
    ]);
    await expect(page.getByTestId('env-badge')).toHaveText('STAGING');
  });

  await test.step('the dashboard has figures from the API', async () => {
    await menu(page).filter({ hasText: 'Dashboard' }).click();
    await expect(page.getByText('Waiting for review')).toBeVisible();
    await expect(page.getByText('0 over the target of 30 min')).toBeVisible();
  });

  await test.step('scripts in the browser cannot get at the tokens', async () => {
    const cookies = await page.context().cookies();
    const own = cookies.filter(({ name }) => name.startsWith('__Host-'));
    expect(own.map(({ name }) => name).sort()).toEqual([
      '__Host-celis_staff',
      '__Host-celis_staff_device',
      '__Host-celis_staff_seen',
    ]);
    for (const cookie of own) {
      expect(cookie).toMatchObject({ httpOnly: true, secure: true, sameSite: 'Strict' });
    }
    expect(await page.evaluate(() => document.cookie)).toBe('');
    expect(await page.content()).not.toMatch(/eyJ[\w-]+\./);
    for (const body of await Promise.all(seen)) expect(body).not.toMatch(/eyJ[\w-]+\./);
  });

  await test.step('switches to Somali and back', async () => {
    await page.getByRole('button', { name: 'Soomaali' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Guddiga xogta');
    await expect(page.locator('html')).toHaveAttribute('lang', 'so');
    await page.getByRole('button', { name: 'English' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Dashboard');
  });

  await test.step('stays signed in when the tokens are renewed', async () => {
    // Tokens live for 60 seconds here, so every request renews them; these run at once.
    const paths = ['/', '/queue', '/users', '/catalog'];
    for (let round = 0; round < 2; round++) {
      const responses = await Promise.all(paths.map((path) => page.request.get(path)));
      expect(responses.map((response) => new URL(response.url()).pathname)).toEqual(paths);
    }
    await page.reload();
    await expect(page.getByText('Waiting for review')).toBeVisible();
  });

  await test.step('signs out for good', async () => {
    const before = await page.context().cookies();
    await page.getByRole('button', { name: 'Account' }).click();
    await page.getByRole('menuitem', { name: 'Sign out' }).click();
    await expect(page).toHaveURL('/login');
    await page.goto('/');
    await expect(page).toHaveURL('/login');
    // A copy of the cookies is worth nothing now.
    await page.context().addCookies(before);
    await page.goto('/');
    await expect(page).toHaveURL('/login?reason=expired');
  });

  await test.step('comes back with an email link in another browser', async () => {
    const context = await browser.newContext();
    const other = await context.newPage();
    await other.goto('/login');
    await other.getByRole('tab', { name: 'Email' }).click();
    await other.getByLabel('Email address').fill(ADMIN.email);
    const link = await emailLink(async () => {
      await other.getByRole('button', { name: 'Send link' }).click();
      await expect(other.getByText('Check your email')).toBeVisible();
    });
    await other.goto(link);
    await other.getByRole('button', { name: 'Continue' }).click();
    await expect(other.getByRole('heading', { name: 'Two-factor code' })).toBeVisible();
    await expect(other.getByTestId('totp-secret')).toHaveCount(0);

    // The first factor alone opens nothing.
    await other.goto('/');
    await expect(other).toHaveURL('/login/two-factor');
    await other.getByLabel('6-digit code').fill('000000');
    await other.getByRole('button', { name: 'Verify' }).click();
    await expect(other.getByRole('alert').filter({ hasText: 'not correct' })).toBeVisible();
    // Each code works once: the first sign-in has used the current one.
    await other.getByLabel('6-digit code').fill(totp(secret, 1));
    await other.getByRole('button', { name: 'Verify' }).click();
    await expect(other.getByRole('heading', { level: 1 })).toHaveText('Dashboard');
    await context.close();
  });

  expect(problems).toEqual([]);
});

test('a moderator cannot open the pages for admins', async ({ page }) => {
  await page.goto('/');
  await signInFirstTime(page, MODERATOR.phone);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Dashboard');
  await expect(menu(page)).toHaveText([...EVERYONE, 'Banned terms']);

  for (const path of ['/catalog', '/locations', '/audit-log', '/audit-log/anything']) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(403);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'You do not have access to this page',
    );
  }
  expect((await page.goto('/banned-terms'))?.status()).toBe(200);
});

test('a senior moderator has the menu of a moderator', async ({ page }) => {
  await page.goto('/');
  await signInFirstTime(page, SENIOR.phone);
  await expect(menu(page)).toHaveText([...EVERYONE, 'Banned terms']);
});

test('people who are not staff stay outside', async ({ page }) => {
  for (const phone of [NOT_STAFF.phone, '061 000 0099']) {
    await page.context().clearCookies();
    await page.goto('/login');
    await enterPhone(page, phone);
    await expect(page.getByText('This account has no access to Celis Admin.')).toBeVisible();
    await page.goto('/');
    await expect(page).toHaveURL('/login');
  }
});

/** Everything the server sends to the page. */
function collectBodies(page: Page): Promise<string>[] {
  const bodies: Promise<string>[] = [];
  page.on('response', (response) => {
    bodies.push(response.text().catch(() => ''));
  });
  return bodies;
}
