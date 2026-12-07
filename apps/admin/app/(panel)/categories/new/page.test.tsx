import { Children, isValidElement, type ReactElement, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { NewCategoryScreen } from '@/features/categories';

import NewCategoryPage, { metadata } from './page';

const permissions = vi.hoisted(() => ({
  requirePermission: vi.fn<(rule: string) => Promise<void>>(),
}));
vi.mock('@/lib/permissions.server', () => permissions);

describe('the /categories/new page', () => {
  it('is gated by categories.manage before anything is drawn', async () => {
    permissions.requirePermission.mockRejectedValueOnce(new Error('NEXT_REDIRECT'));
    await expect(NewCategoryPage()).rejects.toThrow('NEXT_REDIRECT');
    expect(permissions.requirePermission).toHaveBeenCalledWith('categories.manage');
  });

  it('draws the empty category form', async () => {
    permissions.requirePermission.mockResolvedValueOnce(undefined);
    const page: ReactElement<{ children?: ReactNode }> = await NewCategoryPage();
    const types = Children.toArray(page.props.children)
      .filter((child) => isValidElement(child))
      .map((child) => child.type);
    expect(types).toContain(NewCategoryScreen);
    expect(metadata.title).toBe('New category');
  });
});
