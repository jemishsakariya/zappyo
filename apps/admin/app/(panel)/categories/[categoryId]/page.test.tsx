import { Children, isValidElement, type ReactElement, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { EditCategoryScreen } from '@/features/categories';

import CategoryPage, { metadata } from './page';

const permissions = vi.hoisted(() => ({
  requirePermission: vi.fn<(rule: string) => Promise<void>>(),
}));
vi.mock('@/lib/permissions.server', () => permissions);

const params = Promise.resolve({ categoryId: 'cat-1' });

describe('the /categories/[categoryId] page', () => {
  it('is gated by categories.manage before anything is drawn', async () => {
    permissions.requirePermission.mockRejectedValueOnce(new Error('NEXT_REDIRECT'));
    await expect(CategoryPage({ params })).rejects.toThrow('NEXT_REDIRECT');
    expect(permissions.requirePermission).toHaveBeenCalledWith('categories.manage');
  });

  it('draws the form of the category in the address', async () => {
    permissions.requirePermission.mockResolvedValueOnce(undefined);
    const page: ReactElement<{ children?: ReactNode }> = await CategoryPage({ params });
    const screen = Children.toArray(page.props.children).find(
      (child): child is ReactElement<{ categoryId: string }> =>
        isValidElement(child) && child.type === EditCategoryScreen,
    );
    expect(screen?.props).toEqual({ categoryId: 'cat-1' });
    expect(metadata.title).toBe('Category');
  });
});
