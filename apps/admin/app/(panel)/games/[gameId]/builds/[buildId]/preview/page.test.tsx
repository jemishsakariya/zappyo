import { isValidElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { GameBuildPreviewTab } from '@/features/games';

import GameBuildPreviewPage, { metadata } from './page';

const permissions = vi.hoisted(() => ({
  requirePermission: vi.fn<(rule: string) => Promise<void>>(),
}));
vi.mock('@/lib/permissions.server', () => permissions);
vi.mock('@/lib/env', () => ({
  getEnv: () => ({
    adminOrigin: 'https://admin.zappyo.games',
    gameDomain: 'play.zappyo.games',
    gameDomainProtocol: 'https',
  }),
}));

const params = Promise.resolve({ gameId: 'game-1', buildId: 'build-1' });

describe('the /games/[gameId]/builds/[buildId]/preview page', () => {
  it('is gated by games.preview before anything is drawn', async () => {
    permissions.requirePermission.mockRejectedValueOnce(new Error('NEXT_REDIRECT'));
    await expect(GameBuildPreviewPage({ params })).rejects.toThrow('NEXT_REDIRECT');
    expect(permissions.requirePermission).toHaveBeenCalledWith('games.preview');
  });

  it('previews the build in the address on the game domain, framed by the panel', async () => {
    permissions.requirePermission.mockResolvedValueOnce(undefined);
    const page = await GameBuildPreviewPage({ params });
    expect(isValidElement(page) && page.type === GameBuildPreviewTab).toBe(true);
    expect(page.props).toEqual({
      buildId: 'build-1',
      hosting: {
        gameDomain: 'play.zappyo.games',
        protocol: 'https',
        siteOrigin: 'https://admin.zappyo.games',
      },
    });
    expect(metadata.title).toBe('Preview');
  });
});
