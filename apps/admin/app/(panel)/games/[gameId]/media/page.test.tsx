import { isValidElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { GameMediaTab } from '@/features/games';

import GameMediaPage, { metadata } from './page';

const permissions = vi.hoisted(() => ({
  requirePermission: vi.fn<(rule: string) => Promise<void>>(),
}));
vi.mock('@/lib/permissions.server', () => permissions);

describe('the /games/[gameId]/media page', () => {
  it('is gated by games.view before anything is drawn', async () => {
    permissions.requirePermission.mockRejectedValueOnce(new Error('NEXT_REDIRECT'));
    await expect(GameMediaPage()).rejects.toThrow('NEXT_REDIRECT');
    expect(permissions.requirePermission).toHaveBeenCalledWith('games.view');
  });

  it('draws the tab', async () => {
    permissions.requirePermission.mockResolvedValueOnce(undefined);
    const page = await GameMediaPage();
    expect(isValidElement(page) && page.type === GameMediaTab).toBe(true);
    expect(metadata.title).toBe('Media');
  });
});
