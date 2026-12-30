// @vitest-environment jsdom
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import PanelError from '@/app/(panel)/error';
import { IDLE_LIMIT_MS } from '@/lib/idle';
import { loadPage } from '@/lib/navigate';

import { AccountMenu } from './account-menu';
import { EnvBadge } from './env-badge';
import { IdleGuard } from './idle-guard';
import { LanguageToggle } from './language-toggle';
import { LocaleProvider } from './messages';
import { Sidebar } from './section-nav';
import { Toaster } from './ui/sonner';

const refresh = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({
  usePathname: () => '/users/42',
  useRouter: () => ({ refresh }),
}));
vi.mock('@/lib/navigate', () => ({ loadPage: vi.fn() }));

const post = vi.fn<(path: string, init: RequestInit) => Promise<Response>>();
beforeEach(() => {
  vi.stubGlobal('fetch', post);
  post.mockImplementation(() => Promise.resolve(new Response(null, { status: 204 })));
  // jsdom has neither.
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn() }));
  Element.prototype.setPointerCapture = vi.fn();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  localStorage.clear();
});
const requests = () => post.mock.calls.map(([path]) => path);

describe('Sidebar', () => {
  const links = () =>
    within(screen.getByRole('navigation'))
      .getAllByRole('link')
      .map((link) => link.textContent);

  it('shows moderators no admin pages, and marks the current one', () => {
    render(<Sidebar role="moderator" />);
    expect(links()).toEqual([
      'Dashboard',
      'Queue',
      'Listings',
      'Users',
      'Reports',
      'Appeals',
      'Banned terms',
    ]);
    expect(screen.getByRole('link', { current: 'page' })).toHaveTextContent('Users');
  });

  it('shows admins everything, in Somali if they like', () => {
    render(
      <LocaleProvider locale="so">
        <Sidebar role="admin" />
      </LocaleProvider>,
    );
    expect(links()).toHaveLength(10);
    expect(links()).toContain('Diiwaanka falalka');
  });
});

describe('EnvBadge', () => {
  it.each([
    ['development', 'DEV'],
    ['staging', 'STAGING'],
    ['production', 'PROD'],
  ] as const)('%s → %s', (env, text) => {
    render(<EnvBadge env={env} />);
    expect(screen.getByTestId('env-badge')).toHaveTextContent(text);
  });
});

describe('PanelError', () => {
  it('offers to try again and names the reference, not the message', async () => {
    const retry = vi.fn();
    render(
      <PanelError
        error={Object.assign(new Error('secret detail'), { digest: '42' })}
        retry={retry}
      />,
    );
    expect(screen.queryByText(/secret detail/)).toBeNull();
    expect(screen.getByText('Reference: 42')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalledOnce();
  });
});

describe('LanguageToggle', () => {
  it('stores the language and loads the texts', async () => {
    render(<LanguageToggle />);
    await userEvent.click(screen.getByRole('button', { name: 'Soomaali' }));
    expect(post.mock.calls[0]).toMatchObject(['/api/locale', { body: '{"locale":"so"}' }]);
    await waitFor(() => {
      expect(refresh).toHaveBeenCalledOnce();
    });
  });

  it('says in a toast when that fails', async () => {
    post.mockResolvedValueOnce(
      Response.json({ error: { code: 'SERVICE_UNAVAILABLE' } }, { status: 503 }),
    );
    render(
      <>
        <LanguageToggle />
        <Toaster />
      </>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Soomaali' }));
    expect(await screen.findByText(/cannot be reached/)).toBeInTheDocument();
  });
});

describe('AccountMenu', () => {
  it('signs out', async () => {
    render(<AccountMenu name="Amina" role="senior_moderator" />);
    await userEvent.click(screen.getByRole('button', { name: 'Account' }));
    expect(screen.getByText('Senior moderator')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('menuitem', { name: 'Sign out' }));
    await waitFor(() => {
      expect(loadPage).toHaveBeenCalledWith('/login');
    });
    expect(requests()).toEqual(['/api/auth/logout']);
  });
});

describe('IdleGuard', () => {
  const MINUTE = 60_000;
  const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

  it('signs out after 30 minutes without activity', async () => {
    vi.useFakeTimers();
    render(<IdleGuard />);
    await pass(IDLE_LIMIT_MS - MINUTE);
    expect(loadPage).not.toHaveBeenCalled();
    await pass(MINUTE);
    expect(requests()).toEqual(['/api/auth/logout']);
    expect(loadPage).toHaveBeenCalledWith('/login?reason=idle');
  });

  it('stays, and tells the server, while somebody works here or in another tab', async () => {
    vi.useFakeTimers();
    render(<IdleGuard />);
    await pass(20 * MINUTE);
    act(() => {
      window.dispatchEvent(new Event('keydown'));
    });
    expect(requests()).toEqual(['/api/auth/keep-alive']);
    await pass(20 * MINUTE);
    localStorage.setItem('celis-admin-active-at', String(Date.now()));
    await pass(20 * MINUTE);
    expect(requests()).not.toContain('/api/auth/logout');
  });

  it('does not wake up a session after the computer slept', async () => {
    vi.useFakeTimers();
    render(<IdleGuard />);
    vi.setSystemTime(Date.now() + 2 * IDLE_LIMIT_MS);
    act(() => {
      window.dispatchEvent(new Event('pointermove'));
    });
    await pass(0);
    expect(loadPage).toHaveBeenCalledWith('/login?reason=idle');
  });
});
