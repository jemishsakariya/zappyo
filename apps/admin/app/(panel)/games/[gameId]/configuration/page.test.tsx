import { isValidElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { GameConfigurationSummary } from '@/features/games';

import GameConfigurationPage, { metadata } from './page';

const permissions = vi.hoisted(() => ({
  requirePermission: vi.fn<(rule: string) => Promise<void>>(),
}));
vi.mock('@/lib/permissions.server', () => permissions);

describe('the /games/[gameId]/configuration page', () => {
  it('is gated by games.view before anything is drawn', async () => {
    permissions.requirePermission.mockRejectedValueOnce(new Error('NEXT_REDIRECT'));
    await expect(GameConfigurationPage()).rejects.toThrow('NEXT_REDIRECT');
    expect(permissions.requirePermission).toHaveBeenCalledWith('games.view');
  });

  it('draws the tab', async () => {
    permissions.requirePermission.mockResolvedValueOnce(undefined);
    const page = await GameConfigurationPage();
    expect(isValidElement(page) && page.type === GameConfigurationSummary).toBe(true);
    expect(metadata.title).toBe('Game configuration');
  });
});
