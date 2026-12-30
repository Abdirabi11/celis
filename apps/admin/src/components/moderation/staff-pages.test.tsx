// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ReportGroup, UserRole, UserStatus } from '@celis/contracts';

import { Toaster } from '@/components/ui/sonner';
import { userActions } from '@/lib/user-actions';
import { makeCase, person, uuid } from '@/test/moderation';

import { AppealsList } from './appeals-list';
import { ReportsInbox } from './reports-inbox';
import { UserActions } from './user-actions';

const refresh = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));

const post = vi.fn<(path: string, init: RequestInit) => Promise<Response>>();
beforeEach(() => {
  vi.stubGlobal('fetch', post);
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn() }));
  Element.prototype.setPointerCapture = vi.fn();
  post.mockImplementation(() => Promise.resolve(new Response(null, { status: 204 })));
});
afterEach(() => {
  vi.unstubAllGlobals();
  post.mockReset();
});
const bodies = () =>
  post.mock.calls.map(([path, init]) => [path, JSON.parse(init.body as string) as unknown]);
const refused = () =>
  Promise.resolve(Response.json({ error: { code: 'CONFLICT' } }, { status: 409 }));

describe('userActions', () => {
  const as = (role: 'moderator' | 'senior_moderator' | 'admin') => ({ id: uuid(1), role });
  const user = (status: UserStatus, role: UserRole = 'user') => ({ id: uuid(2), role, status });

  it.each([
    ['moderator', 'active', ['limit']],
    ['moderator', 'suspended', []],
    ['senior_moderator', 'active', ['limit', 'suspend', 'ban']],
    ['senior_moderator', 'banned', ['unban']],
    ['admin', 'suspended', ['suspend', 'ban', 'unban']],
    ['admin', 'deleted', []],
  ] as const)('%s, account is %s: %j', (role, status, actions) => {
    expect(userActions(as(role), user(status)).actions).toEqual(actions);
  });

  it('offers nothing about oneself or a colleague of the same rank', () => {
    const me = as('senior_moderator');
    expect(userActions(me, { ...user('active'), id: me.id })).toEqual({
      actions: [],
      hint: 'self',
    });
    expect(userActions(me, user('active', 'senior_moderator')).hint).toBe('colleague');
    expect(userActions(me, user('active', 'moderator')).actions).toContain('ban');
  });
});

describe('UserActions', () => {
  const open = () => {
    render(
      <>
        <UserActions
          me={{ id: uuid(1), role: 'senior_moderator' }}
          user={{
            id: uuid(2),
            displayName: 'Cali',
            role: 'user',
            status: 'active',
            statusUntil: null,
            locale: 'en',
            reportsFiledCount: 0,
          }}
        />
        <Toaster />
      </>,
    );
  };

  it('bans only with a reason, a note and a confirmation', async () => {
    post.mockResolvedValue(Response.json({ status: 'banned', until: null }));
    open();
    await userEvent.click(screen.getByRole('button', { name: 'Ban' }));
    const dialog = screen.getByRole('dialog', { name: 'Ban Cali' });
    const confirm = within(dialog).getByRole('button', { name: 'Ban' });
    await userEvent.click(confirm);
    expect(
      within(dialog)
        .getAllByRole('alert')
        .map((alert) => alert.textContent),
    ).toEqual(['Choose a reason.', 'Write a note.', 'Confirm that this is the right person.']);
    expect(post).not.toHaveBeenCalled();

    await userEvent.click(within(dialog).getByRole('radio', { name: /Suspected scam/ }));
    expect(screen.getByTestId('seller-message')).toHaveAttribute('lang', 'en');
    await userEvent.type(within(dialog).getByLabelText(/Note/), 'Took deposits');
    await userEvent.click(within(dialog).getByRole('checkbox'));
    await userEvent.click(confirm);
    expect(await screen.findByText('Cali is banned')).toBeInTheDocument();
    expect(screen.getByText('Recorded in the audit log.')).toBeInTheDocument();
    expect(bodies()).toEqual([
      [`/api/users/${uuid(2)}/ban`, { note: 'Took deposits', reasonCode: 'scam_suspected' }],
    ]);
    expect(refresh).toHaveBeenCalledOnce();
  });

  it('suspends for a number of days, and takes the new status back on failure', async () => {
    let answer!: (response: Response) => void;
    post.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    open();
    await userEvent.click(screen.getByRole('button', { name: 'Suspend' }));
    const dialog = screen.getByRole('dialog');
    await userEvent.keyboard('8');
    await userEvent.type(within(dialog).getByLabelText(/Note/), 'x');
    await userEvent.type(within(dialog).getByLabelText('Days'), '400');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Suspend' }));
    expect(within(dialog).getByRole('alert')).toHaveTextContent('1 to 365');
    await userEvent.clear(within(dialog).getByLabelText('Days'));
    await userEvent.type(within(dialog).getByLabelText('Days'), '7{Enter}');
    expect(screen.getByTestId('user-status')).toHaveTextContent('Suspended');
    expect(bodies()[0]?.[1]).toEqual({ note: 'x', reasonCode: 'scam_suspected', days: 7 });
    answer(await refused());
    await waitFor(() => {
      expect(screen.getByTestId('user-status')).toHaveTextContent('Active');
    });
  });
});

describe('ReportsInbox', () => {
  const report = (n: number, actioned: number, dismissed: number) => ({
    id: uuid(n),
    targetType: 'listing' as const,
    targetId: uuid(101),
    reason: 'scam' as const,
    details: null,
    status: 'open' as const,
    createdAt: '2026-12-30T08:00:00.000Z',
    reporter: { ...person(), reportsActioned: actioned, reportsDismissed: dismissed },
  });
  const group = (): ReportGroup =>
    ({
      targetType: 'listing',
      targetId: uuid(101),
      openCount: 2,
      reasons: { scam: 2 },
      since: '2026-12-30T08:00:00.000Z',
      listing: makeCase(1).listing,
      owner: person(),
      reports: [report(21, 0, 0), report(22, 1, 3)],
    }) as unknown as ReportGroup;
  const open = () => {
    render(
      <>
        <ReportsInbox groups={[group()]} />
        <Toaster />
      </>,
    );
  };

  it('says how often a reporter was right', () => {
    open();
    expect(screen.getAllByTestId('reliability').map((badge) => badge.textContent)).toEqual([
      'First report',
      'Upheld 1 of 4 earlier reports',
    ]);
  });

  it('answers all reports of a listing', async () => {
    open();
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss all' }));
    expect(screen.getByText('No open reports.')).toBeInTheDocument();
    expect(await screen.findByText('Report dismissed')).toBeInTheDocument();
    expect(bodies()).toEqual(
      [21, 22].map((n) => [`/api/reports/${uuid(n)}/resolve`, { resolution: 'dismissed' }]),
    );
  });

  it('shows a report again when it was not saved', async () => {
    post.mockImplementationOnce(refused);
    open();
    const [first] = screen.getAllByRole('button', { name: 'Uphold' });
    if (first) await userEvent.click(first);
    expect(await screen.findByText(/Somebody was faster/)).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Uphold' })).toHaveLength(2);
  });
});

describe('AppealsList', () => {
  const appeal = (isOwnDecision: boolean) => ({
    id: uuid(70),
    message: 'It is mine!',
    isOwnDecision,
    decision: null,
  });

  it('hides appeals against own decisions', () => {
    render(<AppealsList cases={[makeCase(1, { source: 'appeal', appeal: appeal(true) })]} />);
    expect(screen.getByText('No appeals for you.')).toBeInTheDocument();
  });

  it('accepts only with a note', async () => {
    render(
      <>
        <AppealsList cases={[makeCase(1, { source: 'appeal', appeal: appeal(false) })]} />
        <Toaster />
      </>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Accept' }));
    const dialog = screen.getByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Accept' }));
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Write a note.');
    expect(post).not.toHaveBeenCalled();
    await userEvent.type(within(dialog).getByLabelText(/Note/), 'Receipt seen');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Accept' }));
    expect(await screen.findByText('Appeal accepted')).toBeInTheDocument();
  });
});
