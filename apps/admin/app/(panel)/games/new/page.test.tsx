import { Children, isValidElement, type ReactElement, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { NewGameScreen } from '@/features/games';

import NewGamePage, { metadata } from './page';

const permissions = vi.hoisted(() => ({
  requirePermission: vi.fn<(rule: string) => Promise<void>>(),
}));
vi.mock('@/lib/permissions.server', () => permissions);

describe('the /games/new page', () => {
  it('is gated by games.create before anything is drawn', async () => {
    permissions.requirePermission.mockRejectedValueOnce(new Error('NEXT_REDIRECT'));
    await expect(NewGamePage()).rejects.toThrow('NEXT_REDIRECT');
    expect(permissions.requirePermission).toHaveBeenCalledWith('games.create');
  });

  it('draws the create form for an admin who may create games', async () => {
    permissions.requirePermission.mockResolvedValueOnce(undefined);
    const page: ReactElement<{ children?: ReactNode }> = await NewGamePage();
    const types = Children.toArray(page.props.children)
      .filter((child) => isValidElement(child))
      .map((child) => child.type);
    expect(types).toContain(NewGameScreen);
    expect(metadata.title).toBe('New game');
  });
});
