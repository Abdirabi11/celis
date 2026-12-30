import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';

import { expect } from '@playwright/test';

import type { Page } from '@playwright/test';

/** The accounts of apps/api/scripts/staff-env.mjs. */
export const ADMIN = { phone: '061 000 0001', email: 'admin@example.com' };
export const MODERATOR = { phone: '061 000 0002' };
export const SENIOR = { phone: '061 000 0003' };
export const NOT_STAFF = { phone: '061 000 0004' };
export const QUEUE_MODERATOR = { phone: '061 000 0005' };
export const QUEUE_SENIOR = { phone: '061 000 0006' };
export const CATALOG_ADMIN = { phone: '061 000 0007' };

const messages = () => readFileSync(process.env.E2E_MESSAGES ?? '', 'utf8');

/** What arrives after `action`, as soon as it matches. */
async function nextMessage(pattern: RegExp, action: () => Promise<void>): Promise<string> {
  const before = messages().length;
  await action();
  let found = '';
  await expect
    .poll(() => (found = pattern.exec(messages().slice(before))?.[0] ?? ''), { timeout: 10_000 })
    .not.toBe('');
  return found;
}

/** What an authenticator app shows (RFC 6238). `offset` 1: the next code. */
export function totp(secret: string, offset = 0): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits = Array.from(secret, (c) => alphabet.indexOf(c).toString(2).padStart(5, '0')).join('');
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => Number.parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000) + offset));
  const mac = createHmac('sha1', key).update(counter).digest();
  const number = mac.readUInt32BE((mac.at(-1) ?? 0) & 0x0f) & 0x7fff_ffff;
  return String(number % 1_000_000).padStart(6, '0');
}

/** Types the phone number and the code of the SMS. */
export async function enterPhone(page: Page, phone: string): Promise<void> {
  await page.getByLabel('Phone number').fill(phone);
  const code = await nextMessage(/\b\d{6}\b(?!\d)/, async () => {
    await page.getByRole('button', { name: 'Send code' }).click();
    await expect(page.getByLabel('6-digit code')).toBeVisible();
  });
  await page.getByLabel('6-digit code').fill(code);
  await page.getByRole('button', { name: 'Continue' }).click();
}

export const emailLink = (action: () => Promise<void>) =>
  nextMessage(/https?:\/\/\S+#token=\S+/, action);

/** First sign-in: also sets up the authenticator app. Returns its secret. */
export async function signInFirstTime(page: Page, phone: string): Promise<string> {
  await enterPhone(page, phone);
  await expect(page.getByRole('heading', { name: 'Set up two-factor sign-in' })).toBeVisible();
  const secret = (await page.getByTestId('totp-secret').innerText()).trim();
  await page.getByLabel('6-digit code').fill(totp(secret));
  await page.getByRole('button', { name: 'Verify' }).click();
  return secret;
}

export const menu = (page: Page) => page.getByRole('navigation').first().getByRole('link');

/** Errors in the console, such as scripts or styles that the security policy blocks. */
export function collectProblems(page: Page): string[] {
  const problems: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  page.on('pageerror', (error) => problems.push(error.message));
  return problems;
}
