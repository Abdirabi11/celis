import { act, renderHook } from '@testing-library/react-native';

import {
  blockSession,
  clearTokens,
  getTokens,
  saveTokens,
  unblockSession,
  useSessionStatus,
} from './session';

const TOKENS = { accessToken: 'a', refreshToken: 'r' };

test('goes through all states, and tells the screens', async () => {
  const { result } = await renderHook(useSessionStatus);
  expect(result.current).toBe('loading');

  const go = async (step: () => unknown) => {
    await act(async () => {
      await step();
    });
    return result.current;
  };
  expect(await go(getTokens)).toBe('signedOut');
  expect(await go(() => saveTokens(TOKENS))).toBe('signedIn');

  expect(
    await go(() => {
      blockSession('suspended');
    }),
  ).toBe('suspended');
  // Kept, to ask again.
  await expect(getTokens()).resolves.toEqual(TOKENS);
  expect(await go(unblockSession)).toBe('signedIn');

  expect(await go(() => clearTokens('expired'))).toBe('expired');
  await expect(getTokens()).resolves.toBeNull();
  // Nothing to unblock: an expired session stays one.
  expect(await go(unblockSession)).toBe('expired');

  // Refused while signing in, so there are no tokens.
  expect(
    await go(() => {
      blockSession('banned');
    }),
  ).toBe('banned');
  expect(await go(unblockSession)).toBe('signedOut');
  expect(await go(() => saveTokens(TOKENS))).toBe('signedIn');
  expect(await go(() => clearTokens())).toBe('signedOut');
});
