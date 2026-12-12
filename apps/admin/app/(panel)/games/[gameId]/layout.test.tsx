import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { GameEditorShell } from '@/features/games';

import GameEditorLayout from './layout';

const permissions = vi.hoisted(() => ({
  requirePermission: vi.fn<(rule: string) => Promise<void>>(),
}));
vi.mock('@/lib/permissions.server', () => permissions);

const params = Promise.resolve({ gameId: 'game-1' });
const tab = <p>Builds</p>;

describe('the /games/[gameId] layout', () => {
  it('is gated by games.view before anything is drawn', async () => {
    permissions.requirePermission.mockRejectedValueOnce(new Error('NEXT_REDIRECT'));
    await expect(GameEditorLayout({ params, children: tab })).rejects.toThrow('NEXT_REDIRECT');
    expect(permissions.requirePermission).toHaveBeenCalledWith('games.view');
  });

  it('draws the editor of the game in the address around the open tab', async () => {
    permissions.requirePermission.mockResolvedValueOnce(undefined);
    const layout: ReactElement<{ gameId: string; children: ReactNode }> = await GameEditorLayout({
      params,
      children: tab,
    });
    expect(isValidElement(layout) && layout.type === GameEditorShell).toBe(true);
    expect(layout.props).toEqual({ gameId: 'game-1', children: tab });
  });
});
