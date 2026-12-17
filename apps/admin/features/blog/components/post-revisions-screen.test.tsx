import { screen, waitFor, within } from '@testing-library/react';
import type {
  AdminBlogPost,
  ContentActionBody,
  ContentRevision,
  ContentRevisionSummary,
  ListContentRevisionsQuery,
} from '@zappyo/validation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { currentToasts, toast } from '@/components/feedback/toast-store';
import type { ListResult } from '@/services/api-client';
import { ApiError } from '@/services/api-error';
import { renderInPanel } from '@/test/admin-users-samples';
import { WINTER_POST_ID, sampleBlogPost } from '@/test/blog-samples';
import { memoryRouter } from '@/test/memory-router';

import { BlogPostRevisionsScreen } from './post-revisions-screen';

vi.mock('next/navigation', () => import('@/test/memory-router'));

const api = vi.hoisted(() => ({
  postPath: (id: string) => `/blog/posts/${id}`,
  getBlogPost: vi.fn<(id: string) => Promise<AdminBlogPost>>(),
  listBlogPostRevisions:
    vi.fn<
      (id: string, params: ListContentRevisionsQuery) => Promise<ListResult<ContentRevisionSummary>>
    >(),
  getBlogPostRevision: vi.fn<(id: string, revisionId: string) => Promise<ContentRevision>>(),
  restoreBlogPostRevision:
    vi.fn<(id: string, revisionId: string, body: ContentActionBody) => Promise<AdminBlogPost>>(),
}));
vi.mock('../api/blog-posts.api', () => api);

const UPDATED_AT = '2026-12-04T10:00:00.000Z';

function summary(number: number, title: string): ContentRevisionSummary {
  return {
    id: `rev-${String(number)}`,
    revisionNumber: number,
    title,
    createdAt: `2026-12-0${String(number)}T09:00:00.000Z`,
    createdBy: { id: '01900000-0000-7000-8000-0000000000ad', displayName: 'Rita Editor' },
  };
}

function renderScreen(): ReturnType<typeof renderInPanel> {
  return renderInPanel(<BlogPostRevisionsScreen postId={WINTER_POST_ID} />, {
    permissions: ['blog.manage'],
  });
}

beforeEach(() => {
  memoryRouter.reset(`/blog/posts/${WINTER_POST_ID}/revisions`);
  toast.clear();
  api.getBlogPost.mockReset().mockResolvedValue(sampleBlogPost());
  const rows = [summary(2, 'Ten winter games'), summary(1, 'Winter games')];
  api.listBlogPostRevisions
    .mockReset()
    .mockResolvedValue({ data: rows, meta: { page: 1, pageSize: 24, total: 2, totalPages: 1 } });
  api.getBlogPostRevision.mockReset().mockResolvedValue({
    ...summary(1, 'Winter games'),
    contentJson: null,
    contentHtml: '<p>Snow.</p>',
  });
  api.restoreBlogPostRevision.mockReset();
});

describe('the post revisions', () => {
  it('list the saved versions with a way back to the editor', async () => {
    renderScreen();
    expect(screen.getByText('Loading the revisions')).toBeDefined();
    await screen.findByRole('button', { name: 'Revision 2' });
    expect(screen.getByRole('link', { name: 'Back to the editor' }).getAttribute('href')).toBe(
      `/blog/posts/${WINTER_POST_ID}`,
    );
    expect(api.listBlogPostRevisions).toHaveBeenCalledWith(
      WINTER_POST_ID,
      { page: 1, pageSize: 24 },
      expect.anything(),
    );
  });

  it('restore one after asking, as a new revision', async () => {
    api.restoreBlogPostRevision.mockResolvedValue(
      sampleBlogPost({ title: 'Winter games', revisionNumber: 3, status: 'DRAFT' }),
    );
    const user = renderScreen();
    await user.click(await screen.findByRole('button', { name: 'Revision 1' }));
    await user.click(await screen.findByRole('button', { name: 'Restore…' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Restore revision 1?' });
    expect(within(dialog).getByText(/replace the post’s current ones/)).toBeDefined();
    await user.click(within(dialog).getByRole('button', { name: 'Restore revision' }));
    await waitFor(() => {
      expect(api.restoreBlogPostRevision).toHaveBeenCalledWith(WINTER_POST_ID, 'rev-1', {
        updatedAt: UPDATED_AT,
      });
    });
    expect(await screen.findByText(/The current one is revision 3\./)).toBeDefined();
    expect(currentToasts().map((item) => item.message)).toEqual([
      'Revision 1 restored as revision 3',
    ]);
  });

  it('say so when the post does not exist', async () => {
    api.getBlogPost.mockRejectedValue(
      new ApiError({ status: 404, code: 'NOT_FOUND', message: 'Gone.', requestId: 'req-9' }),
    );
    renderScreen();
    expect(await screen.findByRole('heading', { name: 'This post does not exist' })).toBeDefined();
  });
});
