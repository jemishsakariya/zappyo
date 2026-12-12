import { describe, expect, it, vi } from 'vitest';

import GamePage from './page';

const permissions = vi.hoisted(() => ({
  requirePermission: vi.fn<(rule: string) => Promise<void>>(),
}));
vi.mock('@/lib/permissions.server', () => permissions);

const navigation = vi.hoisted(() => ({
  redirect: vi.fn((href: string) => {
    throw new Error(`NEXT_REDIRECT ${href}`);
  }),
}));
vi.mock('next/navigation', () => navigation);

const params = Promise.resolve({ gameId: 'game-1' });

describe('the /games/[gameId] page', () => {
  it('is gated by games.view before it sends the admin on', async () => {
    permissions.requirePermission.mockRejectedValueOnce(new Error('NEXT_REDIRECT /login'));
    await expect(GamePage({ params })).rejects.toThrow('NEXT_REDIRECT /login');
    expect(permissions.requirePermission).toHaveBeenCalledWith('games.view');
    expect(navigation.redirect).not.toHaveBeenCalled();
  });

  it('opens the editor on its first tab', async () => {
    permissions.requirePermission.mockResolvedValueOnce(undefined);
    await expect(GamePage({ params })).rejects.toThrow('NEXT_REDIRECT /games/game-1/configuration');
  });
});
