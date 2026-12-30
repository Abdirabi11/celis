import { readFileSync } from 'node:fs';

import { expect, test } from '@playwright/test';

import { LOCALES } from '@celis/i18n';
import { APP_MESSAGES } from '@celis/i18n/app';

import { acceptTerms, collectProblems, nextMessage, signUp } from './visitor';

LOCALES.forEach((locale, index) => {
  test(`${locale}: signs in with a phone code, and out again`, async ({ page, context }) => {
    const { account, login } = APP_MESSAGES[locale];
    await signUp(page, locale, `61 000 010${String(index)}`);

    // The tokens are out of reach for scripts.
    expect(await page.evaluate(() => document.cookie)).not.toContain('session');
    const cookies = await context.cookies();
    expect(cookies.find(({ name }) => name === '__Host-celis_session')).toMatchObject({
      httpOnly: true,
      secure: true,
      sameSite: 'Lax',
    });

    await page.getByRole('button', { name: account.logout }).click();
    await expect(page).toHaveURL(new RegExp(`/${locale}$`));
    await page.goto(`/${locale}/account`);
    await expect(page).toHaveURL(/\/login\?next=/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(login.title);
  });
});

test('signs in with a link by email', async ({ page }) => {
  const { login, account } = APP_MESSAGES.en;
  await page.goto('/en/login');
  await expect(async () => {
    await page.getByRole('button', { name: login.useEmail }).click();
    await expect(page.getByLabel(login.email)).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await page.getByLabel(login.email).fill('Amina@Example.com');
  const link = await nextMessage(/https?:\/\/\S+#token=[\w-]+/, async () => {
    await page.getByRole('button', { name: login.sendLink }).click();
    await expect(page.getByRole('heading', { name: login.linkSentTitle })).toBeVisible();
  });
  expect(link).toContain('http://localhost:3193/auth/email#');
  await page.goto(link);
  await expect(page).toHaveURL(/\/en\/auth\/email#token=/);
  await page.getByRole('button', { name: login.continue }).click();
  await acceptTerms(page, 'en');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(account.title);

  // It works once.
  await page.goto('/en');
  await page.goto(link);
  await page.getByRole('button', { name: login.continue }).click();
  await expect(page.getByText(APP_MESSAGES.en.codes.MAGIC_LINK_INVALID)).toBeVisible();
});

test('the account from the first name to deletion', async ({ page, browser }) => {
  test.setTimeout(240_000);
  const { profile, sessions, language, deletion, nav } = APP_MESSAGES.en;
  await signUp(page, 'en', '61 000 0110');
  const signedUpAt = Date.now();
  // From here on: the question for consent is an error answer, which browsers log.
  const problems = collectProblems(page);

  await page.getByRole('link', { name: profile.title }).click();
  await expect(page.getByText('+252 61 ••• ••10')).toBeVisible();
  await page.getByLabel(profile.name).fill('Amina Cali');
  await page.getByLabel(profile.city).selectOption('Mogadishu');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText(profile.saved)).toBeVisible();
  await page.reload();
  await expect(page.getByLabel(profile.name)).toHaveValue('Amina Cali');
  await expect(page.getByLabel(profile.city).locator('option:checked')).toHaveText('Mogadishu');

  // Another device, which is then signed out from here.
  const phone = await browser.newContext();
  const other = await phone.newPage();
  await other.goto('/en/login');
  // The API counts by the minutes of its clock: a number gets no other code in the next one either.
  const nextCodeAt = (Math.floor(signedUpAt / 60_000) + 2) * 60_000 + 1_000;
  await other.waitForTimeout(Math.max(0, nextCodeAt - Date.now()));
  const code = await nextMessage(/\b\d{6}\b(?!\d)/, async () => {
    await other.getByLabel(APP_MESSAGES.en.login.phone).fill('61 000 0110');
    await other.getByRole('button', { name: APP_MESSAGES.en.login.sendCode }).click();
    await expect(other.getByLabel(APP_MESSAGES.en.login.code)).toBeVisible();
  });
  await other.getByLabel(APP_MESSAGES.en.login.code).fill(code);
  await other.getByRole('button', { name: APP_MESSAGES.en.login.continue }).click();
  await expect(other.getByText('Amina Cali')).toBeVisible();

  // More than a minute has passed: the tokens have been renewed without anybody noticing.
  await page.goto('/en/account/sessions');
  await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(2);
  await page.getByRole('button', { name: /^Sign out Website/ }).click();
  await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(1);
  await expect(page.getByText(sessions.current)).toBeVisible();
  await other.goto('/en/account');
  await expect(other).toHaveURL(/\/login\?/);
  await phone.close();

  await page.goto('/en/account/language');
  await page.getByRole('main').getByRole('button', { name: 'العربية' }).click();
  await expect(page).toHaveURL(/\/ar\/account\/language$/);
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await page.getByRole('main').getByRole('button', { name: 'English' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(language.title);

  await page.goto('/en/account/delete');
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: deletion.export }).click();
  const file = await (await download).path();
  expect(JSON.parse(readFileSync(file, 'utf8'))).toMatchObject({
    formatVersion: 1,
    profile: { displayName: 'Amina Cali' },
  });
  await page.getByRole('button', { name: deletion.action }).click();
  await expect(page.getByText(deletion.confirmNeeded)).toBeVisible();
  await page.getByLabel(deletion.confirm).check();
  await page.getByRole('button', { name: deletion.action }).click();
  await expect(page.getByRole('heading', { name: deletion.doneTitle })).toBeVisible();
  await page.goto('/en/account');
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByRole('link', { name: nav.home }).first()).toBeVisible();
  expect(problems).toEqual([]);
});
