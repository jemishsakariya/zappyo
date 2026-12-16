import { screen, waitFor, within } from '@testing-library/react';
import type {
  AdminBlogAuthor,
  AdminBlogCategory,
  AdminBlogTag,
  ListBlogTaxonomyQuery,
  UpdateBlogCategoryBody,
} from '@zappyo/validation';
import type { JSX } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { currentToasts, toast } from '@/components/feedback/toast-store';
import type { MediaFieldProps } from '@/components/pickers/media-picker';
import type { ListResult } from '@/services/api-client';
import { ApiError } from '@/services/api-error';
import { renderInPanel } from '@/test/admin-users-samples';
import {
  GUIDES_CATEGORY_ID,
  MAYA_AUTHOR_ID,
  NEWS_CATEGORY_ID,
  OMAR_AUTHOR_ID,
  TIPS_TAG_ID,
  WINTER_IMAGE,
  sampleBlogAuthor,
  sampleBlogCategory,
  sampleBlogTag,
  taxonomyPage,
} from '@/test/blog-samples';
import { memoryRouter } from '@/test/memory-router';

import type {
  NewBlogAuthorBody,
  NewBlogCategoryBody,
  NewBlogTagBody,
} from '../api/blog-taxonomy.api';
import { BlogAuthorsScreen } from './blog-authors-screen';
import { BlogCategoriesScreen } from './blog-categories-screen';
import { BlogTagsScreen } from './blog-tags-screen';

vi.mock('next/navigation', () => import('@/test/memory-router'));

const api = vi.hoisted(() => ({
  listBlogCategories:
    vi.fn<(params: ListBlogTaxonomyQuery) => Promise<ListResult<AdminBlogCategory>>>(),
  createBlogCategory: vi.fn<(body: NewBlogCategoryBody) => Promise<AdminBlogCategory>>(),
  updateBlogCategory:
    vi.fn<(id: string, body: UpdateBlogCategoryBody) => Promise<AdminBlogCategory>>(),
  deleteBlogCategory: vi.fn<(id: string) => Promise<void>>(),
  listBlogTags: vi.fn<(params: ListBlogTaxonomyQuery) => Promise<ListResult<AdminBlogTag>>>(),
  createBlogTag: vi.fn<(body: NewBlogTagBody) => Promise<AdminBlogTag>>(),
  updateBlogTag: vi.fn(),
  deleteBlogTag: vi.fn<(id: string) => Promise<void>>(),
  listBlogAuthors: vi.fn<(params: ListBlogTaxonomyQuery) => Promise<ListResult<AdminBlogAuthor>>>(),
  createBlogAuthor: vi.fn<(body: NewBlogAuthorBody) => Promise<AdminBlogAuthor>>(),
  updateBlogAuthor: vi.fn(),
  deleteBlogAuthor: vi.fn<(id: string) => Promise<void>>(),
}));
vi.mock('../api/blog-taxonomy.api', () => api);

// The real picker is tested on its own; here a plain stand-in chooses one photo.
vi.mock('@/components/pickers/media-picker', async () => {
  const samples = await import('@/test/blog-samples');
  return {
    MediaField: ({ label, onChange }: MediaFieldProps): JSX.Element => (
      <button
        type="button"
        onClick={() => {
          onChange(samples.WINTER_IMAGE);
        }}
      >
        Choose {label}
      </button>
    ),
  };
});

const SAVED_AT = '2026-12-16T10:00:00.000Z';

let categories: AdminBlogCategory[] = [];

function taken(what: string): ApiError {
  return new ApiError({
    status: 409,
    code: 'SLUG_TAKEN',
    message: `Another ${what} already uses this slug.`,
    requestId: 'req-2',
  });
}

function rowOf(name: string): HTMLElement {
  const row = screen.getByRole('button', { name }).closest('tr');
  if (row === null) {
    throw new Error(`No row for ${name}.`);
  }
  return row;
}

async function openDelete(
  user: ReturnType<typeof renderInPanel>,
  name: string,
): Promise<HTMLElement> {
  await user.click(await screen.findByRole('button', { name: `Actions for ${name}` }));
  await user.click(
    within(await screen.findByRole('menu')).getByRole('menuitem', { name: 'Delete…' }),
  );
  return screen.findByRole('alertdialog', { name: `Delete "${name}"?` });
}

function renderCategories(): ReturnType<typeof renderInPanel> {
  return renderInPanel(<BlogCategoriesScreen />, { permissions: ['blog.manage'] });
}

beforeEach(() => {
  memoryRouter.reset('/blog/categories');
  toast.clear();
  for (const mock of Object.values(api)) {
    mock.mockReset();
  }
  categories = [
    sampleBlogCategory({ postsCount: 3 }),
    sampleBlogCategory({ id: GUIDES_CATEGORY_ID, slug: 'guides', name: 'Guides', postsCount: 0 }),
  ];
  api.listBlogCategories.mockImplementation((params) =>
    Promise.resolve(taxonomyPage(categories, params)),
  );
  api.listBlogTags.mockImplementation((params) =>
    Promise.resolve(taxonomyPage([sampleBlogTag({ postsCount: 4 })], params)),
  );
  api.listBlogAuthors.mockImplementation((params) =>
    Promise.resolve(
      taxonomyPage(
        [
          sampleBlogAuthor({ avatar: WINTER_IMAGE, avatarMediaId: WINTER_IMAGE.id }),
          sampleBlogAuthor({ id: OMAR_AUTHOR_ID, name: 'Omar Writer', postsCount: 0 }),
        ],
        params,
      ),
    ),
  );
});

describe('the blog categories', () => {
  it('show a loading state, then each category with its page, posts and order', async () => {
    renderCategories();
    expect(screen.getByText('Loading the blog categories')).toBeDefined();
    await screen.findByRole('button', { name: 'News' });
    expect(within(rowOf('News')).getByText('/blog/category/news')).toBeDefined();
    expect(within(rowOf('News')).getByText('3 posts')).toBeDefined();
    expect(within(rowOf('Guides')).getByText('0 posts')).toBeDefined();
  });

  it('show the error state with the request id', async () => {
    api.listBlogCategories.mockRejectedValue(
      new ApiError({ status: 500, code: 'INTERNAL_ERROR', message: 'Down.', requestId: 'req-4' }),
    );
    renderCategories();
    expect(await screen.findByText('We could not load the blog categories')).toBeDefined();
    expect(screen.getByText(/req-4/)).toBeDefined();
  });

  it('show the empty state, which offers the first category', async () => {
    categories = [];
    renderCategories();
    expect(await screen.findByText('No blog categories yet')).toBeDefined();
    expect(screen.getAllByRole('button', { name: 'New category' })).toHaveLength(2);
  });

  it('say when a search matches nothing', async () => {
    memoryRouter.reset('/blog/categories?q=nothing');
    renderCategories();
    expect(await screen.findByText('No blog categories match these filters')).toBeDefined();
  });

  it('create a category with a slug made from its name', async () => {
    api.createBlogCategory.mockResolvedValue(
      sampleBlogCategory({ id: '01900000-0000-7000-8000-0000000001c3', name: 'Updates' }),
    );
    const user = renderCategories();
    await screen.findByRole('button', { name: 'News' });
    await user.click(screen.getAllByRole('button', { name: 'New category' })[0] ?? document.body);
    const dialog = await screen.findByRole('dialog', { name: 'New blog category' });
    await user.type(within(dialog).getByLabelText('Name (required)'), 'Game updates');
    expect(within(dialog).getByLabelText('Slug (required)')).toHaveProperty(
      'value',
      'game-updates',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Create category' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(api.createBlogCategory).toHaveBeenCalledWith({
      name: 'Game updates',
      slug: 'game-updates',
      description: '',
      sortOrder: 0,
    });
    expect(api.listBlogCategories).toHaveBeenCalledTimes(2);
  });

  it('put a duplicate name on the name field, and keep the dialog open', async () => {
    api.createBlogCategory.mockRejectedValue(taken('category'));
    const user = renderCategories();
    await screen.findByRole('button', { name: 'News' });
    await user.click(screen.getAllByRole('button', { name: 'New category' })[0] ?? document.body);
    const dialog = await screen.findByRole('dialog', { name: 'New blog category' });
    await user.type(within(dialog).getByLabelText('Name (required)'), 'News');
    await user.click(within(dialog).getByRole('button', { name: 'Create category' }));
    expect(
      await within(dialog).findByText(
        'Another category already has this name. Choose another name.',
      ),
    ).toBeDefined();
    expect(within(dialog).getByLabelText('Name (required)').getAttribute('aria-invalid')).toBe(
      'true',
    );
  });

  it('put a typed slug another category uses on the slug field', async () => {
    api.createBlogCategory.mockRejectedValue(taken('category'));
    const user = renderCategories();
    await screen.findByRole('button', { name: 'News' });
    await user.click(screen.getAllByRole('button', { name: 'New category' })[0] ?? document.body);
    const dialog = await screen.findByRole('dialog', { name: 'New blog category' });
    await user.type(within(dialog).getByLabelText('Name (required)'), 'Game news');
    const slug = within(dialog).getByLabelText('Slug (required)');
    await user.clear(slug);
    await user.type(slug, 'news');
    await user.click(within(dialog).getByRole('button', { name: 'Create category' }));
    expect(
      await within(dialog).findByText('Another category already uses this slug.'),
    ).toBeDefined();
    expect(slug.getAttribute('aria-invalid')).toBe('true');
  });

  it('edit a category from its name, against the version shown', async () => {
    api.updateBlogCategory.mockResolvedValue(sampleBlogCategory({ name: 'Latest news' }));
    const user = renderCategories();
    await user.click(await screen.findByRole('button', { name: 'News' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit "News"' });
    const name = within(dialog).getByLabelText('Name (required)');
    await user.clear(name);
    await user.type(name, 'Latest news');
    // The slug follows the name; a category's page is public, so the old address redirects.
    expect(within(dialog).getByText(/the old address redirects to it/)).toBeDefined();
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(api.updateBlogCategory).toHaveBeenCalledWith(NEWS_CATEGORY_ID, {
        name: 'Latest news',
        slug: 'latest-news',
        description: '',
        sortOrder: 0,
        updatedAt: '2026-11-01T09:00:00.000Z',
      });
    });
  });

  it('refuse to delete a category posts use, saying how many', async () => {
    const user = renderCategories();
    const dialog = await openDelete(user, 'News');
    expect(
      within(dialog).getByText(
        '3 posts use this category. Move them to another category first, then delete it.',
      ),
    ).toBeDefined();
    expect(within(dialog).getByRole('button', { name: 'Delete category' })).toHaveProperty(
      'disabled',
      true,
    );
    expect(api.deleteBlogCategory).not.toHaveBeenCalled();
  });

  it('show the refusal when a post took the category meanwhile', async () => {
    api.deleteBlogCategory.mockRejectedValue(
      new ApiError({
        status: 422,
        code: 'BLOG_CATEGORY_HAS_POSTS',
        message: 'Posts still use this category. Move them to another category first.',
        requestId: 'req-6',
      }),
    );
    const user = renderCategories();
    const dialog = await openDelete(user, 'Guides');
    await user.click(within(dialog).getByRole('button', { name: 'Delete category' }));
    expect(
      await within(dialog).findByText(
        'Posts still use this category. Move them to another category first.',
      ),
    ).toBeDefined();
  });

  it('delete a category no post uses, after asking', async () => {
    api.deleteBlogCategory.mockImplementation((id) => {
      categories = categories.filter((category) => category.id !== id);
      return Promise.resolve();
    });
    const user = renderCategories();
    const dialog = await openDelete(user, 'Guides');
    await user.click(within(dialog).getByRole('button', { name: 'Delete category' }));
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Guides' })).toBeNull();
    });
    expect(api.deleteBlogCategory).toHaveBeenCalledWith(GUIDES_CATEGORY_ID);
    expect(currentToasts().map((item) => item.message)).toContain(
      'Guides deleted. The website updates within a few seconds.',
    );
  });
});

describe('the blog tags', () => {
  it('create a tag, and put a duplicate name on the name field', async () => {
    api.createBlogTag.mockRejectedValueOnce(taken('tag'));
    api.createBlogTag.mockResolvedValueOnce(sampleBlogTag({ name: 'Guides', updatedAt: SAVED_AT }));
    const user = renderInPanel(<BlogTagsScreen />, { permissions: ['blog.manage'] });
    await screen.findByRole('button', { name: 'Tips' });
    await user.click(screen.getAllByRole('button', { name: 'New tag' })[0] ?? document.body);
    const dialog = await screen.findByRole('dialog', { name: 'New blog tag' });
    const name = within(dialog).getByLabelText('Name (required)');
    await user.type(name, 'Tips');
    await user.click(within(dialog).getByRole('button', { name: 'Create tag' }));
    expect(
      await within(dialog).findByText('Another tag already has this name. Choose another name.'),
    ).toBeDefined();
    await user.clear(name);
    await user.type(name, 'Guides');
    await user.click(within(dialog).getByRole('button', { name: 'Create tag' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(api.createBlogTag).toHaveBeenLastCalledWith({ name: 'Guides', slug: 'guides' });
  });

  it('say how many posts lose a tag before deleting it', async () => {
    api.deleteBlogTag.mockResolvedValue(undefined);
    const user = renderInPanel(<BlogTagsScreen />, { permissions: ['blog.manage'] });
    const dialog = await openDelete(user, 'Tips');
    expect(
      within(dialog).getByText('It is taken off 4 posts, and deleted. This cannot be undone.'),
    ).toBeDefined();
    await user.click(within(dialog).getByRole('button', { name: 'Delete tag' }));
    await waitFor(() => {
      expect(api.deleteBlogTag).toHaveBeenCalledWith(TIPS_TAG_ID);
    });
  });
});

describe('the blog authors', () => {
  it('list each author with a photo and posts, and create one with a bio and photo', async () => {
    api.createBlogAuthor.mockResolvedValue(sampleBlogAuthor({ name: 'Ada Writer' }));
    const user = renderInPanel(<BlogAuthorsScreen />, { permissions: ['blog.manage'] });
    await screen.findByRole('button', { name: 'Maya Writer' });
    expect(within(rowOf('Maya Writer')).getByText('2 posts')).toBeDefined();
    expect(rowOf('Maya Writer').querySelector('img')?.getAttribute('src')).toBe(WINTER_IMAGE.url);
    await user.click(screen.getAllByRole('button', { name: 'New author' })[0] ?? document.body);
    const dialog = await screen.findByRole('dialog', { name: 'New author' });
    await user.type(within(dialog).getByLabelText('Name (required)'), 'Ada Writer');
    await user.type(within(dialog).getByLabelText('Bio'), 'Plays everything.');
    await user.click(within(dialog).getByRole('button', { name: 'Choose Photo' }));
    await user.click(within(dialog).getByRole('button', { name: 'Create author' }));
    await waitFor(() => {
      expect(api.createBlogAuthor).toHaveBeenCalledWith({
        name: 'Ada Writer',
        slug: 'ada-writer',
        bio: 'Plays everything.',
        avatarMediaId: WINTER_IMAGE.id,
      });
    });
  });

  it('refuse to delete the author of posts, saying how many, and delete one with none', async () => {
    api.deleteBlogAuthor.mockResolvedValue(undefined);
    const user = renderInPanel(<BlogAuthorsScreen />, { permissions: ['blog.manage'] });
    const blocked = await openDelete(user, 'Maya Writer');
    expect(
      within(blocked).getByText(
        '2 posts are written by this author. Choose another author for them first, then delete it.',
      ),
    ).toBeDefined();
    expect(within(blocked).getByRole('button', { name: 'Delete author' })).toHaveProperty(
      'disabled',
      true,
    );
    await user.click(within(blocked).getByRole('button', { name: 'Cancel' }));
    const free = await openDelete(user, 'Omar Writer');
    await user.click(within(free).getByRole('button', { name: 'Delete author' }));
    await waitFor(() => {
      expect(api.deleteBlogAuthor).toHaveBeenCalledWith(OMAR_AUTHOR_ID);
    });
    expect(api.deleteBlogAuthor).not.toHaveBeenCalledWith(MAYA_AUTHOR_ID);
  });
});
