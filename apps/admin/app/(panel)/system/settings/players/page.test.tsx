import { Children, isValidElement, type ReactElement, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { PageBreadcrumbs } from '@/components/layout/breadcrumbs';
import { PlayerSettingsScreen } from '@/features/settings';

import PlayerSettingsPage, { metadata } from './page';

const permissions = vi.hoisted(() => ({
  requirePermission: vi.fn<(rule: string) => Promise<void>>(),
}));
vi.mock('@/lib/permissions.server', () => permissions);

describe('the /system/settings/players page', () => {
  it('is gated by settings.manage before anything is drawn', async () => {
    permissions.requirePermission.mockRejectedValueOnce(new Error('NEXT_REDIRECT'));
    await expect(PlayerSettingsPage()).rejects.toThrow('NEXT_REDIRECT');
    expect(permissions.requirePermission).toHaveBeenCalledWith('settings.manage');
  });

  it('draws the Player settings with a Players breadcrumb', async () => {
    permissions.requirePermission.mockResolvedValueOnce(undefined);
    const page: ReactElement<{ children?: ReactNode }> = await PlayerSettingsPage();
    const parts = Children.toArray(page.props.children).filter(isValidElement);
    const crumbs = parts.find(
      (child): child is ReactElement<{ items: unknown }> => child.type === PageBreadcrumbs,
    );
    expect(crumbs?.props).toEqual({ items: [{ label: 'Players' }] });
    expect(parts.some((child) => child.type === PlayerSettingsScreen)).toBe(true);
    expect(metadata.title).toBe('Player settings');
  });
});
