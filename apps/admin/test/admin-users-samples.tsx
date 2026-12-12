import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AdminUser, PermissionKey, Role } from '@zappyo/validation';
import type { ReactNode } from 'react';

import { Toaster } from '@/components/feedback/toaster';
import { PanelConfigProvider } from '@/components/providers/panel-config';
import { SessionProvider } from '@/components/providers/session-provider';
import type { ListResult } from '@/services/api-client';
import { createQueryClient } from '@/services/query-client';
import { sampleSession } from '@/test/sample-session';

/** Samples for the admin users feature tests: accounts, roles and the panel's providers. */

/** The signed-in admin of these tests (the sample session). */
export const ME_ID = sampleSession().admin.id;

export const SUPER_ADMIN_ROLE: Role = {
  id: '01900000-0000-7000-8000-0000000000a1',
  key: 'super-admin',
  name: 'Super Admin',
  description: 'Everything.',
  isSystem: true,
  permissions: [],
  adminCount: 1,
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
};

export const GAME_MANAGER_ROLE: Role = {
  ...SUPER_ADMIN_ROLE,
  id: '01900000-0000-7000-8000-0000000000a2',
  key: 'game-manager',
  name: 'Game manager',
  description: 'Games and builds.',
  permissions: ['dashboard.view', 'games.view', 'games.edit'],
  adminCount: 2,
};

/** A custom role nobody holds. */
export const READER_ROLE: Role = {
  ...SUPER_ADMIN_ROLE,
  id: '01900000-0000-7000-8000-0000000000a3',
  key: 'dashboard-reader',
  name: 'Dashboard reader',
  description: 'Only the dashboard.',
  isSystem: false,
  permissions: ['dashboard.view'],
  adminCount: 0,
};

/** An admin as the API answers it. */
export function sampleAdmin(overrides: Partial<AdminUser> = {}): AdminUser {
  return {
    id: '01900000-0000-7000-8000-000000000002',
    email: 'grace@example.com',
    displayName: 'Grace',
    status: 'ACTIVE',
    isActive: true,
    isTwoFactorEnrolled: false,
    lockedUntil: null,
    lastLoginAt: '2026-12-04T10:15:00.000Z',
    roles: [{ id: GAME_MANAGER_ROLE.id, key: GAME_MANAGER_ROLE.key, name: GAME_MANAGER_ROLE.name }],
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    ...overrides,
  };
}

export function pageOf<Item>(items: Item[]): ListResult<Item> {
  return {
    data: items,
    meta: { page: 1, pageSize: 24, total: items.length, totalPages: items.length === 0 ? 0 : 1 },
  };
}

/** The media host of the samples (test/media-samples.ts). */
export const TEST_PANEL_CONFIG = {
  mediaBaseUrl: 'https://assets.example.test',
  webOrigin: 'https://site.example.test',
};

/** Renders inside the providers of the panel: config, query cache (no retries), session and toasts. */
export function renderInPanel(
  children: ReactNode,
  {
    permissions = ['admin-users.manage'],
    client = createQueryClient(),
  }: {
    permissions?: readonly PermissionKey[];
    /** Pass one to reach the cache from the test, as a background refetch would. */
    client?: QueryClient;
  } = {},
): ReturnType<typeof userEvent.setup> {
  client.setDefaultOptions({ queries: { retry: false } });
  render(
    <PanelConfigProvider config={TEST_PANEL_CONFIG}>
      <QueryClientProvider client={client}>
        <SessionProvider session={sampleSession({ permissions: [...permissions] })}>
          {children}
          <Toaster />
        </SessionProvider>
      </QueryClientProvider>
    </PanelConfigProvider>,
  );
  return userEvent.setup();
}
