import { isValidElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { GameBasicTab } from '@/features/games';

import GameBasicPage, { metadata } from './page';

const permissions = vi.hoisted(() => ({
  requirePermission: vi.fn<(rule: string) => Promise<void>>(),
}));
vi.mock('@/lib/permissions.server', () => permissions);

describe('the /games/[gameId]/basic page', () => {
  it('is gated by games.view before anything is drawn', async () => {
    permissions.requirePermission.mockRejectedValueOnce(new Error('NEXT_REDIRECT'));
    await expect(GameBasicPage()).rejects.toThrow('NEXT_REDIRECT');
    expect(permissions.requirePermission).toHaveBeenCalledWith('games.view');
  });

  it('draws the tab', async () => {
    permissions.requirePermission.mockResolvedValueOnce(undefined);
    const page = await GameBasicPage();
    expect(isValidElement(page) && page.type === GameBasicTab).toBe(true);
    expect(metadata.title).toBe('Basic');
  });
});
