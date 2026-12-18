import { Children, isValidElement, type ReactElement, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { PagesBinScreen } from '@/features/pages';

import PagesBinPage, { metadata } from './page';

const permissions = vi.hoisted(() => ({
  requirePermission: vi.fn<(rule: string) => Promise<void>>(),
}));
vi.mock('@/lib/permissions.server', () => permissions);

describe('the /pages/trash page', () => {
  it('is gated by pages.manage before anything is drawn', async () => {
    permissions.requirePermission.mockRejectedValueOnce(new Error('NEXT_REDIRECT'));
    await expect(PagesBinPage()).rejects.toThrow('NEXT_REDIRECT');
    expect(permissions.requirePermission).toHaveBeenCalledWith('pages.manage');
  });

  it('draws the bin under its breadcrumb for an admin who may delete pages', async () => {
    permissions.requirePermission.mockResolvedValueOnce(undefined);
    const page: ReactElement<{ children?: ReactNode }> = await PagesBinPage();
    const types = Children.toArray(page.props.children)
      .filter((child) => isValidElement(child))
      .map((child) => child.type);
    expect(types).toContain(PagesBinScreen);
    expect(metadata.title).toBe('Bin');
  });
});
