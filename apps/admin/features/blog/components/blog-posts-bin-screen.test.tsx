import { screen, waitFor, within } from '@testing-library/react';
import type { AdminBlogPost, AdminBlogPostSummary, ListBlogPostsQuery } from '@zappyo/validation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { currentToasts, toast } from '@/components/feedback/toast-store';
import type { ListResult } from '@/services/api-client';
import { ApiError } from '@/services/api-error';
import { textOf } from '@/test/dom-text';
import { renderInPanel } from '@/test/admin-users-samples';
import {
  WINTER_POST_ID,
  blogPostsPage,
  sampleBlogPost,
  sampleBlogPostSummary,
} from '@/test/blog-samples';
import { memoryRouter } from '@/test/memory-router';

import { BlogPostsBinScreen } from './blog-posts-bin-screen';

vi.mock('next/navigation', () => import('@/test/memory-router'));

const api = vi.hoisted(() => ({
  listBlogPosts: vi.fn<(params: ListBlogPostsQuery) => Promise<ListResult<AdminBlogPostSummary>>>(),
  restoreBlogPost: vi.fn<(id: string) => Promise<AdminBlogPost>>(),
  postPath: (id: string) => `/blog/posts/${id}`,
}));
vi.mock('../api/blog-posts.api', () => api);

const OLD_ID = '01900000-0000-7000-8000-000000000105';
const BINNED_AT = '2026-12-10T09:30:00.000Z';

/** The posts the mocked API holds in the bin. */
let binned: AdminBlogPostSummary[] = [];

function renderBin(): ReturnType<typeof renderInPanel> {
  return renderInPanel(<BlogPostsBinScreen />, { permissions: ['blog.manage'] });
}

function successToasts(): string[] {
  return currentToasts()
    .filter((item) => item.kind === 'success')
    .map((item) => item.message);
}

async function rowOf(title: string): Promise<HTMLElement> {
  const row = (await screen.findByText(title)).closest('tr');
  if (row === null) {
    throw new Error(`No row for ${title}.`);
  }
  return row;
}

async function chooseRestore(user: ReturnType<typeof renderInPanel>, title: string): Promise<void> {
  await rowOf(title);
  await user.click(screen.getByRole('button', { name: `Actions for ${title}` }));
  await user.click(
    within(await screen.findByRole('menu')).getByRole('menuitem', { name: 'Restore' }),
  );
}

beforeEach(() => {
  memoryRouter.reset('/blog/posts/trash');
  toast.clear();
  api.listBlogPosts.mockReset();
  api.restoreBlogPost.mockReset();
  binned = [
    sampleBlogPostSummary({ deletedAt: BINNED_AT, updatedAt: BINNED_AT }),
    sampleBlogPostSummary({
      id: OLD_ID,
      slug: 'old-news',
      title: 'Old news',
      status: 'UNPUBLISHED',
      deletedAt: BINNED_AT,
      updatedAt: BINNED_AT,
    }),
  ];
  api.listBlogPosts.mockImplementation((params) => Promise.resolve(blogPostsPage(binned, params)));
});

describe('the blog posts bin', () => {
  it('shows a loading state, then asks the API for the posts in the bin only', async () => {
    renderBin();
    expect(screen.getByText('Loading the blog posts in the bin')).toBeDefined();
    const row = await rowOf('Ten winter games');
    expect(api.listBlogPosts.mock.calls[0]?.[0]).toMatchObject({ deleted: 'only', page: 1 });
    expect(screen.getByRole('heading', { level: 1, name: 'Bin' })).toBeDefined();
    expect(textOf(row)).toContain('/ten-winter-games');
    expect(textOf(row)).toContain('Published');
    expect(textOf(row)).toContain('10 Dec 2026');
    expect(within(row).queryByRole('link')).toBeNull();
    expect(textOf(await rowOf('Old news'))).toContain('Unpublished');
    expect(screen.getByRole('link', { name: 'Back to the blog posts' }).getAttribute('href')).toBe(
      '/blog/posts',
    );
  });

  it('shows the error state with the request id', async () => {
    api.listBlogPosts.mockRejectedValue(
      new ApiError({ status: 500, code: 'INTERNAL_ERROR', message: 'Down.', requestId: 'req-3' }),
    );
    renderBin();
    expect(await screen.findByText('We could not load the blog posts in the bin')).toBeDefined();
    expect(screen.getByText(/req-3/)).toBeDefined();
  });

  it('says when the bin is empty', async () => {
    binned = [];
    renderBin();
    expect(await screen.findByText('The bin is empty')).toBeDefined();
    expect(
      screen.getByText('Blog posts moved to the bin wait here until they are restored.'),
    ).toBeDefined();
  });

  it('restores a post as a draft after asking, and loads the bin again', async () => {
    api.restoreBlogPost.mockImplementation((id) => {
      binned = binned.filter((post) => post.id !== id);
      return Promise.resolve(sampleBlogPost({ status: 'DRAFT' }));
    });
    const user = renderBin();
    await chooseRestore(user, 'Ten winter games');
    const dialog = await screen.findByRole('alertdialog', {
      name: "Restore 'Ten winter games'?",
    });
    expect(textOf(dialog)).toContain(
      'It comes back as a draft with its revisions and SEO fields, and stays off the website until you publish it.',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Restore post' }));

    await waitFor(() => {
      expect(successToasts()).toEqual(["'Ten winter games' restored as a draft"]);
    });
    expect(api.restoreBlogPost).toHaveBeenCalledWith(WINTER_POST_ID);
    await waitFor(() => {
      expect(screen.queryByText('Ten winter games')).toBeNull();
    });
  });

  it('keeps the dialog open with the reason when another post took the slug', async () => {
    api.restoreBlogPost.mockRejectedValue(
      new ApiError({
        status: 409,
        code: 'SLUG_TAKEN',
        message:
          'Another post now uses this slug. Change that post’s slug first, then restore this one.',
        requestId: 'req-9',
      }),
    );
    const user = renderBin();
    await chooseRestore(user, 'Old news');
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Restore post' }));

    expect(textOf(await within(dialog).findByRole('alert'))).toBe(
      'Another post now uses this slug. Change that post’s slug first, then restore this one.',
    );
    expect(successToasts()).toEqual([]);
  });
});
