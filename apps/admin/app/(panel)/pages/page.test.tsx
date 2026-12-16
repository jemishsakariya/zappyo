import { Children, isValidElement, type ReactElement, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { EditPageScreen, NewPageScreen, PageRevisionsScreen, PagesScreen } from '@/features/pages';
import type { PermissionRule } from '@/lib/permissions';

import PagePage, { metadata as pageMetadata } from './[pageId]/page';
import PageRevisionsPage, { metadata as revisionsMetadata } from './[pageId]/revisions/page';
import NewPagePage, { metadata as newMetadata } from './new/page';
import PagesPage, { metadata } from './page';

const permissions = vi.hoisted(() => ({
  requirePermission: vi.fn<(rule: PermissionRule) => Promise<void>>(),
}));
vi.mock('@/lib/permissions.server', () => permissions);

const params = Promise.resolve({ pageId: 'page-1' });

/** The screen among a page's children (after its breadcrumbs). */
function screenOf(
  page: ReactElement<{ children?: ReactNode }>,
  type: unknown,
): ReactElement | undefined {
  return Children.toArray(page.props.children).find(
    (child): child is ReactElement => isValidElement(child) && child.type === type,
  );
}

describe('the CMS page routes', () => {
  it('are gated by pages.manage before anything is drawn', async () => {
    for (const draw of [
      () => PagesPage(),
      () => NewPagePage(),
      () => PageRevisionsPage({ params }),
    ]) {
      permissions.requirePermission.mockReset().mockRejectedValueOnce(new Error('NEXT_REDIRECT'));
      await expect(draw()).rejects.toThrow('NEXT_REDIRECT');
      expect(permissions.requirePermission).toHaveBeenCalledWith('pages.manage');
    }
  });

  it('open one page to an SEO Manager too, for its SEO fields (decision 0025 point 3)', async () => {
    permissions.requirePermission.mockReset().mockRejectedValueOnce(new Error('NEXT_REDIRECT'));
    await expect(PagePage({ params })).rejects.toThrow('NEXT_REDIRECT');
    expect(permissions.requirePermission).toHaveBeenCalledWith({
      anyOf: ['pages.manage', 'seo.manage'],
    });
  });

  it('draw the table, the empty editor and the editor of the page in the address', async () => {
    permissions.requirePermission.mockReset().mockResolvedValue(undefined);
    expect((await PagesPage()).type).toBe(PagesScreen);
    expect(metadata.title).toBe('Pages');
    expect(screenOf(await NewPagePage(), NewPageScreen)).toBeDefined();
    expect(newMetadata.title).toBe('New page');
    const edit = screenOf(await PagePage({ params }), EditPageScreen);
    expect(edit?.props).toEqual({ pageId: 'page-1' });
    expect(pageMetadata.title).toBe('Page');
    const revisions = screenOf(await PageRevisionsPage({ params }), PageRevisionsScreen);
    expect(revisions?.props).toEqual({ pageId: 'page-1' });
    expect(revisionsMetadata.title).toBe('Page revisions');
  });
});
