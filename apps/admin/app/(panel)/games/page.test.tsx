import { describe, expect, it, vi } from 'vitest';

import { GamesScreen } from '@/features/games';

import GamesPage, { metadata } from './page';

const permissions = vi.hoisted(() => ({
  requirePermission: vi.fn<(rule: string) => Promise<void>>(),
}));
vi.mock('@/lib/permissions.server', () => permissions);

describe('the /games page', () => {
  it('is gated by games.view before anything is drawn', async () => {
    permissions.requirePermission.mockRejectedValueOnce(new Error('NEXT_REDIRECT'));
    await expect(GamesPage()).rejects.toThrow('NEXT_REDIRECT');
    expect(permissions.requirePermission).toHaveBeenCalledWith('games.view');
  });

  it('draws the games screen for an admin who may see games', async () => {
    permissions.requirePermission.mockResolvedValueOnce(undefined);
    const page = await GamesPage();
    expect(page.type).toBe(GamesScreen);
    expect(metadata.title).toBe('Games');
  });
});
