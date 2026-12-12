import { isValidElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { GameContentTab } from '@/features/games';

import GameContentPage, { metadata } from './page';

const permissions = vi.hoisted(() => ({
  requirePermission: vi.fn<(rule: string) => Promise<void>>(),
}));
vi.mock('@/lib/permissions.server', () => permissions);

describe('the /games/[gameId]/content page', () => {
  it('is gated by games.view before anything is drawn', async () => {
    permissions.requirePermission.mockRejectedValueOnce(new Error('NEXT_REDIRECT'));
    await expect(GameContentPage()).rejects.toThrow('NEXT_REDIRECT');
    expect(permissions.requirePermission).toHaveBeenCalledWith('games.view');
  });

  it('draws the tab', async () => {
    permissions.requirePermission.mockResolvedValueOnce(undefined);
    const page = await GameContentPage();
    expect(isValidElement(page) && page.type === GameContentTab).toBe(true);
    expect(metadata.title).toBe('Content');
  });
});
