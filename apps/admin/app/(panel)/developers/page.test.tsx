import { Children, isValidElement, type ReactElement, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { DeveloperScreen, DevelopersScreen } from '@/features/developers';
import type { PermissionRule } from '@/lib/permissions';

import DeveloperPage, { metadata as developerMetadata } from './[developerId]/page';
import DevelopersPage, { metadata as developersMetadata } from './page';

const permissions = vi.hoisted(() => ({
  requirePermission: vi.fn<(rule: PermissionRule) => Promise<void>>(),
}));
vi.mock('@/lib/permissions.server', () => permissions);

const params = Promise.resolve({ developerId: 'developer-1' });

describe('the developer routes', () => {
  it('gate the list and the detail by submissions.view before anything is drawn', async () => {
    permissions.requirePermission.mockReset().mockRejectedValue(new Error('NEXT_REDIRECT'));
    await expect(DevelopersPage()).rejects.toThrow('NEXT_REDIRECT');
    await expect(DeveloperPage({ params })).rejects.toThrow('NEXT_REDIRECT');
    expect(permissions.requirePermission.mock.calls).toEqual([
      ['submissions.view'],
      ['submissions.view'],
    ]);
  });

  it('draw the list, and the detail with the id from the address', async () => {
    permissions.requirePermission.mockReset().mockResolvedValue(undefined);
    expect((await DevelopersPage()).type).toBe(DevelopersScreen);
    expect(developersMetadata.title).toBe('Developers');
    const detail: ReactElement<{ children?: ReactNode }> = await DeveloperPage({ params });
    const screenPart = Children.toArray(detail.props.children)
      .filter(isValidElement)
      .find(
        (child): child is ReactElement<{ developerId: string }> => child.type === DeveloperScreen,
      );
    expect(screenPart?.props).toEqual({ developerId: 'developer-1' });
    expect(developerMetadata.title).toBe('Developer');
  });
});
