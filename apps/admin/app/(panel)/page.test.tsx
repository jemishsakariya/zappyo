import type { ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { DashboardNumbers, WaitingForYou } from '@/features/dashboard';
import { sampleSession } from '@/test/sample-session';

import DashboardPage from './page';

const session = vi.hoisted(() => ({ requireAdminSession: vi.fn() }));
vi.mock('@/services/session.server', () => session);

type WelcomeProps = { numbers: ReactElement | null; waiting: ReactElement | null };

describe('the / page', () => {
  it('shows the games and builds numbers to an admin with dashboard.view', async () => {
    session.requireAdminSession.mockResolvedValueOnce(
      sampleSession({ permissions: ['dashboard.view'] }),
    );
    const page: ReactElement<WelcomeProps> = await DashboardPage();
    expect(page.props.numbers?.type).toBe(DashboardNumbers);
  });

  it('greets an admin without dashboard.view with no numbers', async () => {
    session.requireAdminSession.mockResolvedValueOnce(
      sampleSession({ permissions: ['games.view'] }),
    );
    const page: ReactElement<WelcomeProps> = await DashboardPage();
    expect(page.props.numbers).toBeNull();
    expect(page.props.waiting).toBeNull();
  });

  it('shows Waiting for you to an admin who may open a counted list (P6-AD-08)', async () => {
    for (const permission of ['submissions.view', 'contact.manage', 'reports.manage'] as const) {
      session.requireAdminSession.mockResolvedValueOnce(
        sampleSession({ permissions: [permission] }),
      );
      const page: ReactElement<WelcomeProps> = await DashboardPage();
      expect(page.props.waiting?.type).toBe(WaitingForYou);
    }
  });
});
