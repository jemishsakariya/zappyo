import { beforeEach, describe, expect, it, vi } from 'vitest';

import { sampleSession } from '@/test/sample-session';

import { requirePermission } from './permissions.server';

const { requireAdminSession, redirect } = vi.hoisted(() => ({
  requireAdminSession: vi.fn(),
  redirect: vi.fn((url: string) => {
    throw new Error(`redirect:${url}`);
  }),
}));
vi.mock('server-only', () => ({}));
vi.mock('@/services/session.server', () => ({ requireAdminSession }));
vi.mock('next/navigation', () => ({ redirect }));

beforeEach(() => {
  requireAdminSession.mockResolvedValue(sampleSession({ permissions: ['games.view'] }));
});

describe('requirePermission', () => {
  it('returns the session when the permission is granted', async () => {
    await expect(requirePermission('games.view')).resolves.toMatchObject({
      permissions: ['games.view'],
    });
  });

  it('sends an admin without the permission to /no-access', async () => {
    await expect(requirePermission('admin-users.manage')).rejects.toThrow('redirect:/no-access');
    await expect(requirePermission({ allOf: ['games.view', 'games.edit'] })).rejects.toThrow(
      'redirect:/no-access',
    );
  });
});
