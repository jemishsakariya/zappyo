import { isValidElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { GameBuildDetailTab } from '@/features/games';

import GameBuildPage, { metadata } from './page';

const permissions = vi.hoisted(() => ({
  requirePermission: vi.fn<(rule: string) => Promise<void>>(),
}));
vi.mock('@/lib/permissions.server', () => permissions);

const params = Promise.resolve({ gameId: 'game-1', buildId: 'build-1' });

describe('the /games/[gameId]/builds/[buildId] page', () => {
  it('is gated by games.view before anything is drawn', async () => {
    permissions.requirePermission.mockRejectedValueOnce(new Error('NEXT_REDIRECT'));
    await expect(GameBuildPage({ params })).rejects.toThrow('NEXT_REDIRECT');
    expect(permissions.requirePermission).toHaveBeenCalledWith('games.view');
  });

  it('draws the details of the build in the address', async () => {
    permissions.requirePermission.mockResolvedValueOnce(undefined);
    const page = await GameBuildPage({ params });
    expect(isValidElement(page) && page.type === GameBuildDetailTab).toBe(true);
    expect(page.props).toEqual({ buildId: 'build-1' });
    expect(metadata.title).toBe('Build');
  });
});
