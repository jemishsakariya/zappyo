import { Children, isValidElement, type ReactElement, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { GamesBinScreen } from '@/features/games';

import GamesBinPage, { metadata } from './page';

const permissions = vi.hoisted(() => ({
  requirePermission: vi.fn<(rule: string) => Promise<void>>(),
}));
vi.mock('@/lib/permissions.server', () => permissions);

describe('the /games/trash page', () => {
  it('is gated by games.delete before anything is drawn', async () => {
    permissions.requirePermission.mockRejectedValueOnce(new Error('NEXT_REDIRECT'));
    await expect(GamesBinPage()).rejects.toThrow('NEXT_REDIRECT');
    expect(permissions.requirePermission).toHaveBeenCalledWith('games.delete');
  });

  it('draws the bin under its breadcrumb for an admin who may delete games', async () => {
    permissions.requirePermission.mockResolvedValueOnce(undefined);
    const page: ReactElement<{ children?: ReactNode }> = await GamesBinPage();
    const types = Children.toArray(page.props.children)
      .filter((child) => isValidElement(child))
      .map((child) => child.type);
    expect(types).toContain(GamesBinScreen);
    expect(metadata.title).toBe('Bin');
  });
});
