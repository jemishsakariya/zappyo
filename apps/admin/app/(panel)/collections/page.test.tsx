import { Children, isValidElement, type ReactElement, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import {
  CollectionsScreen,
  EditCollectionScreen,
  NewCollectionScreen,
} from '@/features/collections';
import type { PermissionRule } from '@/lib/permissions';

import CollectionPage, { metadata as collectionMetadata } from './[collectionId]/page';
import NewCollectionPage, { metadata as newMetadata } from './new/page';
import CollectionsPage, { metadata } from './page';

const permissions = vi.hoisted(() => ({
  requirePermission: vi.fn<(rule: PermissionRule) => Promise<void>>(),
}));
vi.mock('@/lib/permissions.server', () => permissions);

const params = Promise.resolve({ collectionId: 'col-1' });

/** The screen among a page's children (after its breadcrumbs). */
function screenOf(
  page: ReactElement<{ children?: ReactNode }>,
  type: unknown,
): ReactElement | undefined {
  return Children.toArray(page.props.children).find(
    (child): child is ReactElement => isValidElement(child) && child.type === type,
  );
}

describe('the collection pages', () => {
  it('are each gated by collections.manage before anything is drawn', async () => {
    for (const draw of [() => CollectionsPage(), () => NewCollectionPage()]) {
      permissions.requirePermission.mockReset().mockRejectedValueOnce(new Error('NEXT_REDIRECT'));
      await expect(draw()).rejects.toThrow('NEXT_REDIRECT');
      expect(permissions.requirePermission).toHaveBeenCalledWith('collections.manage');
    }
  });

  it('opens one collection to an SEO Manager too, for its SEO fields (decision 0025 point 3)', async () => {
    permissions.requirePermission.mockReset().mockRejectedValueOnce(new Error('NEXT_REDIRECT'));
    await expect(CollectionPage({ params })).rejects.toThrow('NEXT_REDIRECT');
    expect(permissions.requirePermission).toHaveBeenCalledWith({
      anyOf: ['collections.manage', 'seo.manage'],
    });
  });

  it('draw the list, the empty form and the form of the collection in the address', async () => {
    permissions.requirePermission.mockReset().mockResolvedValue(undefined);
    expect((await CollectionsPage()).type).toBe(CollectionsScreen);
    expect(metadata.title).toBe('Collections');

    expect(screenOf(await NewCollectionPage(), NewCollectionScreen)).toBeDefined();
    expect(newMetadata.title).toBe('New collection');

    const edit = screenOf(await CollectionPage({ params }), EditCollectionScreen);
    expect(edit?.props).toEqual({ collectionId: 'col-1' });
    expect(collectionMetadata.title).toBe('Collection');
  });
});
