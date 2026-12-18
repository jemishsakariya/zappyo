import { screen, waitFor, within } from '@testing-library/react';
import type {
  AdminBlogAuthor,
  AdminBlogCategory,
  AdminBlogPost,
  AdminBlogPostSummary,
  AdminBlogTag,
  ListBlogPostsQuery,
  ListBlogTaxonomyQuery,
} from '@zappyo/validation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { currentToasts, toast } from '@/components/feedback/toast-store';
import type { ListResult } from '@/services/api-client';
import { ApiError } from '@/services/api-error';
import { renderInPanel } from '@/test/admin-users-samples';
import {
  GUIDES_CATEGORY_ID,
  OMAR_AUTHOR_ID,
  blogPostsPage,
  sampleBlogAuthor,
  sampleBlogCategory,
  sampleBlogPost,
  sampleBlogPostSummary,
  taxonomyPage,
} from '@/test/blog-samples';
import { memoryRouter } from '@/test/memory-router';

import { BlogPostsScreen } from './blog-posts-screen';

vi.mock('next/navigation', () => import('@/test/memory-router'));

const posts = vi.hoisted(() => ({
  listBlogPosts: vi.fn<(params: ListBlogPostsQuery) => Promise<ListResult<AdminBlogPostSummary>>>(),
  deleteBlogPost: vi.fn<(id: string) => Promise<void>>(),
  restoreBlogPost: vi.fn<(id: string) => Promise<AdminBlogPost>>(),
  postPath: (id: string) => `/blog/posts/${id}`,
}));
vi.mock('../api/blog-posts.api', () => posts);

const taxonomy = vi.hoisted(() => ({
  listBlogCategories:
    vi.fn<(params: ListBlogTaxonomyQuery) => Promise<ListResult<AdminBlogCategory>>>(),
  listBlogTags: vi.fn<(params: ListBlogTaxonomyQuery) => Promise<ListResult<AdminBlogTag>>>(),
  listBlogAuthors: vi.fn<(params: ListBlogTaxonomyQuery) => Promise<ListResult<AdminBlogAuthor>>>(),
}));
vi.mock('../api/blog-taxonomy.api', () => taxonomy);

const GUIDE_ID = '01900000-0000-7000-8000-000000000102';
const DRAFT_ID = '01900000-0000-7000-8000-000000000103';
const SCHEDULED_ID = '01900000-0000-7000-8000-000000000104';
const OLD_ID = '01900000-0000-7000-8000-000000000105';

let stored: AdminBlogPostSummary[] = [];

function renderScreen(): ReturnType<typeof renderInPanel> {
  return renderInPanel(<BlogPostsScreen />, { permissions: ['blog.manage'] });
}

async function rowOf(title: string): Promise<HTMLElement> {
  const link = await screen.findByRole('link', { name: title });
  const row = link.closest('tr');
  if (row === null) {
    throw new Error(`No row for ${title}.`);
  }
  return row;
}

beforeEach(() => {
  memoryRouter.reset('/blog/posts');
  toast.clear();
  posts.listBlogPosts.mockReset();
  posts.deleteBlogPost.mockReset();
  posts.restoreBlogPost.mockReset();
  stored = [
    sampleBlogPostSummary(),
    sampleBlogPostSummary({
      id: GUIDE_ID,
      slug: 'how-to-start',
      title: 'How to start',
      author: { id: OMAR_AUTHOR_ID, name: 'Omar Writer' },
      category: { id: GUIDES_CATEGORY_ID, slug: 'guides', name: 'Guides' },
      publishedAt: '2026-12-05T10:00:00.000Z',
    }),
    sampleBlogPostSummary({
      id: DRAFT_ID,
      slug: 'new-ideas',
      title: 'New ideas',
      status: 'DRAFT',
      author: null,
      category: null,
      publishedAt: null,
    }),
    sampleBlogPostSummary({
      id: SCHEDULED_ID,
      slug: 'holiday-picks',
      title: 'Holiday picks',
      status: 'SCHEDULED',
      publishedAt: null,
      scheduledPublishAt: '2026-12-20T09:00:00.000Z',
      isIndexable: false,
    }),
    sampleBlogPostSummary({
      id: OLD_ID,
      slug: 'old-news',
      title: 'Old news',
      status: 'UNPUBLISHED',
    }),
  ];
  posts.listBlogPosts.mockImplementation((params) =>
    Promise.resolve(blogPostsPage(stored, params)),
  );
  taxonomy.listBlogCategories.mockImplementation((params) =>
    Promise.resolve(
      taxonomyPage(
        [sampleBlogCategory(), sampleBlogCategory({ id: GUIDES_CATEGORY_ID, name: 'Guides' })],
        params,
      ),
    ),
  );
  taxonomy.listBlogAuthors.mockImplementation((params) =>
    Promise.resolve(
      taxonomyPage(
        [sampleBlogAuthor(), sampleBlogAuthor({ id: OMAR_AUTHOR_ID, name: 'Omar Writer' })],
        params,
      ),
    ),
  );
});

describe('the blog posts table', () => {
  it('shows a loading state, then each post with its address, author, category, status and dates', async () => {
    renderScreen();
    expect(screen.getByText('Loading the blog posts')).toBeDefined();
    const winter = await rowOf('Ten winter games');
    expect(within(winter).getByText('/blog/ten-winter-games')).toBeDefined();
    expect(within(winter).getByText('Maya Writer')).toBeDefined();
    expect(within(winter).getByText('News')).toBeDefined();
    expect(within(winter).getByText('Published')).toBeDefined();
    expect(within(winter).getByText('3 Dec 2026')).toBeDefined();
    expect(within(winter).getByText('4 Dec 2026')).toBeDefined();
    expect(
      within(winter).getByRole('link', { name: 'Ten winter games' }).getAttribute('href'),
    ).toBe(`/blog/posts/${stored[0]?.id ?? ''}`);

    const draft = await rowOf('New ideas');
    expect(within(draft).getByText('Draft')).toBeDefined();
    expect(within(draft).getAllByText('—')).toHaveLength(3);
    const scheduled = await rowOf('Holiday picks');
    expect(within(scheduled).getByText('Scheduled')).toBeDefined();
    expect(within(scheduled).getByText(/^20 Dec 2026, \d\d:\d\d$/)).toBeDefined();
    expect(within(scheduled).getByText('Not in search')).toBeDefined();
    expect(within(await rowOf('Old news')).getByText('Unpublished')).toBeDefined();
  });

  it('shows the error state with the request id', async () => {
    posts.listBlogPosts.mockRejectedValue(
      new ApiError({ status: 500, code: 'INTERNAL_ERROR', message: 'Down.', requestId: 'req-7' }),
    );
    renderScreen();
    expect(await screen.findByText('We could not load the blog posts')).toBeDefined();
    expect(screen.getByText(/req-7/)).toBeDefined();
  });

  it('shows the empty state, which links to the editor', async () => {
    stored = [];
    renderScreen();
    expect(await screen.findByText('No blog posts yet')).toBeDefined();
    const links = screen.getAllByRole('link', { name: 'New post' });
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/blog/posts/new',
      '/blog/posts/new',
    ]);
  });

  it('says when nothing matches the filters', async () => {
    memoryRouter.reset('/blog/posts?q=nothing');
    renderScreen();
    expect(await screen.findByText('No blog posts match these filters')).toBeDefined();
  });

  it('filters by status on the server', async () => {
    const user = renderScreen();
    await rowOf('Ten winter games');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Status' }), 'DRAFT');
    await rowOf('New ideas');
    expect(screen.queryByRole('link', { name: 'Ten winter games' })).toBeNull();
    expect(memoryRouter.current()).toBe('/blog/posts?status=DRAFT');
    expect(posts.listBlogPosts).toHaveBeenLastCalledWith(
      { page: 1, pageSize: 24, status: 'DRAFT', sort: '-updatedAt', deleted: 'exclude' },
      expect.anything(),
    );
  });

  it('filters by the categories and authors the API lists', async () => {
    const user = renderScreen();
    await rowOf('Ten winter games');
    const category = screen.getByRole('combobox', { name: 'Category' });
    await within(category).findByRole('option', { name: 'Guides' });
    await user.selectOptions(category, GUIDES_CATEGORY_ID);
    await rowOf('How to start');
    expect(screen.queryByRole('link', { name: 'Ten winter games' })).toBeNull();
    expect(memoryRouter.current()).toBe(`/blog/posts?blogCategoryId=${GUIDES_CATEGORY_ID}`);

    const author = screen.getByRole('combobox', { name: 'Author' });
    await within(author).findByRole('option', { name: 'Maya Writer' });
    await user.selectOptions(author, OMAR_AUTHOR_ID);
    await waitFor(() => {
      expect(posts.listBlogPosts).toHaveBeenLastCalledWith(
        {
          page: 1,
          pageSize: 24,
          blogCategoryId: GUIDES_CATEGORY_ID,
          authorId: OMAR_AUTHOR_ID,
          sort: '-updatedAt',
          deleted: 'exclude',
        },
        expect.anything(),
      );
    });
    expect(taxonomy.listBlogCategories).toHaveBeenCalledWith(
      { page: 1, pageSize: 100 },
      expect.anything(),
    );
  });

  it('links to the bin', async () => {
    renderScreen();
    await rowOf('Old news');
    expect(screen.getByRole('link', { name: 'Bin' }).getAttribute('href')).toBe(
      '/blog/posts/trash',
    );
  });

  it('moves a post to the bin after asking, and Undo brings it back as a draft', async () => {
    const oldNews = stored.find((post) => post.id === OLD_ID);
    posts.deleteBlogPost.mockImplementation((id) => {
      stored = stored.filter((post) => post.id !== id);
      return Promise.resolve();
    });
    posts.restoreBlogPost.mockImplementation(() => {
      stored =
        oldNews === undefined ? stored : [...stored, { ...oldNews, status: 'DRAFT' as const }];
      return Promise.resolve(sampleBlogPost({ id: OLD_ID, title: 'Old news', status: 'DRAFT' }));
    });
    const user = renderScreen();
    await rowOf('Old news');
    await user.click(screen.getByRole('button', { name: 'Actions for Old news' }));
    await user.click(
      within(await screen.findByRole('menu')).getByRole('menuitem', { name: 'Move to bin' }),
    );
    const dialog = await screen.findByRole('alertdialog', { name: "Move 'Old news' to the bin?" });
    expect(
      within(dialog).getByText(
        'It leaves the website at once. Other posts stop listing it as related. You can restore it from the bin as a draft.',
      ),
    ).toBeDefined();
    expect(posts.deleteBlogPost).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Move post to bin' }));
    await waitFor(() => {
      expect(screen.queryByRole('link', { name: 'Old news' })).toBeNull();
    });
    expect(posts.deleteBlogPost).toHaveBeenCalledWith(OLD_ID);
    const moved = currentToasts().find((item) => item.kind === 'success');
    expect(moved?.message).toBe(
      "'Old news' moved to the bin. The website updates within a few seconds.",
    );
    const undo = moved?.kind === 'success' ? moved.action : undefined;
    expect(undo?.label).toBe('Undo');
    undo?.onAction();
    await waitFor(() => {
      expect(currentToasts().map((item) => item.message)).toContain(
        "'Old news' restored as a draft",
      );
    });
    expect(posts.restoreBlogPost).toHaveBeenCalledWith(OLD_ID);
    expect(within(await rowOf('Old news')).getByText('Draft')).toBeDefined();
  });
});
