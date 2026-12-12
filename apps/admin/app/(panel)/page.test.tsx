import type { ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { DashboardNumbers } from '@/features/dashboard';
import { sampleSession } from '@/test/sample-session';

import DashboardPage from './page';

const session = vi.hoisted(() => ({ requireAdminSession: vi.fn() }));
vi.mock('@/services/session.server', () => session);

type WelcomeProps = { numbers: ReactElement | null };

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
  });
});
