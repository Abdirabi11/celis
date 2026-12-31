import { readFileSync } from 'node:fs';

import { expect } from '@playwright/test';

import type { Locale } from '@celis/i18n';
import { APP_MESSAGES } from '@celis/i18n/app';

import type { Page } from '@playwright/test';

const messages = () => readFileSync(process.env.E2E_MESSAGES ?? '', 'utf8');

/** What arrives after `action`, as soon as it matches. */
export async function nextMessage(pattern: RegExp, action: () => Promise<void>): Promise<string> {
  const before = messages().length;
  await action();
  let found = '';
  await expect
    .poll(() => (found = pattern.exec(messages().slice(before))?.[0] ?? ''), { timeout: 10_000 })
    .not.toBe('');
  return found;
}

/** Ticks both boxes. The page of a new account. */
export async function acceptTerms(page: Page, locale: Locale): Promise<void> {
  const { consent } = APP_MESSAGES[locale];
  await expect(page.getByRole('heading', { name: consent.title })).toBeVisible();
  for (const box of await page.getByRole('checkbox').all()) await box.check();
  await page.getByRole('button', { name: consent.accept }).click();
}

/** From the sign-in page to the account page, with a number that has no account yet. */
export async function signUp(page: Page, locale: Locale, phone: string): Promise<void> {
  await page.goto(`/${locale}/login`);
  await signUpHere(page, locale, phone);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    APP_MESSAGES[locale].account.title,
    // Several pages after each other, on a computer that may be busy.
    { timeout: 45_000 },
  );
}

/** On the sign-in page. Ends wherever that page leads to. */
export async function signUpHere(page: Page, locale: Locale, phone: string): Promise<void> {
  const { login } = APP_MESSAGES[locale];
  const code = await nextMessage(/\b\d{6}\b(?!\d)/, async () => {
    // The page works only once its script runs.
    await expect(async () => {
      await page.getByLabel(login.phone).fill('');
      await page.getByLabel(login.phone).pressSequentially(phone);
      await expect(page.getByText('Hormuud')).toBeVisible({ timeout: 1_000 });
    }).toPass();
    await page.getByRole('button', { name: login.sendCode }).click();
    await expect(page.getByLabel(login.code)).toBeVisible();
  });
  await page.getByLabel(login.code).fill(code);
  await page.getByRole('button', { name: login.continue }).click();
  await acceptTerms(page, locale);
}

/** Errors in the console, such as scripts or styles that the security policy blocks. */
export function collectProblems(page: Page): string[] {
  const problems: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  page.on('pageerror', (error) => problems.push(error.message));
  return problems;
}
