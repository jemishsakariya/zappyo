import { screen, waitFor, within } from '@testing-library/react';
import type {
  AdminBlogAuthor,
  AdminBlogCategory,
  AdminBlogPost,
  AdminBlogPostSummary,
  AdminBlogTag,
  AdminSeoMetadata,
  ContentActionBody,
  ContentPreviewToken,
  ListBlogPostsQuery,
  ListBlogTaxonomyQuery,
  PermissionKey,
  ScheduleContentBody,
  UpdateBlogPostBody,
} from '@zappyo/validation';
import type { JSX } from 'react';
import { useController, useFormContext } from 'react-hook-form';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { currentToasts, toast } from '@/components/feedback/toast-store';
import type { MediaFieldProps } from '@/components/pickers/media-picker';
import type { PendingTab } from '@/lib/open-tab';
import type { ListResult } from '@/services/api-client';
import { ApiError } from '@/services/api-error';
import { renderInPanel } from '@/test/admin-users-samples';
import {
  GUIDES_CATEGORY_ID,
  MAYA_AUTHOR_ID,
  NEWS_CATEGORY_ID,
  TIPS_TAG_ID,
  WINTER_IMAGE,
  WINTER_POST_ID,
  blogPostsPage,
  sampleBlogAuthor,
  sampleBlogCategory,
  sampleBlogPost,
  sampleBlogPostSummary,
  sampleBlogTag,
  taxonomyPage,
} from '@/test/blog-samples';
import { memoryRouter } from '@/test/memory-router';
import { sampleSeoMetadata } from '@/test/seo-samples';

import type { NewBlogPostBody } from '../api/blog-posts.api';
import { EditBlogPostScreen, NewBlogPostScreen } from './post-editor-screen';

vi.mock('next/navigation', () => import('@/test/memory-router'));

const api = vi.hoisted(() => ({
  postPath: (id: string) => `/blog/posts/${id}`,
  listBlogPosts: vi.fn<(params: ListBlogPostsQuery) => Promise<ListResult<AdminBlogPostSummary>>>(),
  getBlogPost: vi.fn<(id: string) => Promise<AdminBlogPost>>(),
  createBlogPost: vi.fn<(body: NewBlogPostBody) => Promise<AdminBlogPost>>(),
  updateBlogPost: vi.fn<(id: string, body: UpdateBlogPostBody) => Promise<AdminBlogPost>>(),
  publishBlogPost: vi.fn<(id: string, body: ContentActionBody) => Promise<AdminBlogPost>>(),
  scheduleBlogPost: vi.fn<(id: string, body: ScheduleContentBody) => Promise<AdminBlogPost>>(),
  unpublishBlogPost: vi.fn<(id: string, body: ContentActionBody) => Promise<AdminBlogPost>>(),
  createBlogPostPreviewToken: vi.fn<(id: string) => Promise<ContentPreviewToken>>(),
  deleteBlogPost: vi.fn<(id: string) => Promise<void>>(),
  restoreBlogPost: vi.fn<(id: string) => Promise<AdminBlogPost>>(),
}));
vi.mock('../api/blog-posts.api', () => api);

const taxonomy = vi.hoisted(() => ({
  listBlogCategories:
    vi.fn<(params: ListBlogTaxonomyQuery) => Promise<ListResult<AdminBlogCategory>>>(),
  listBlogTags: vi.fn<(params: ListBlogTaxonomyQuery) => Promise<ListResult<AdminBlogTag>>>(),
  listBlogAuthors: vi.fn<(params: ListBlogTaxonomyQuery) => Promise<ListResult<AdminBlogAuthor>>>(),
}));
vi.mock('../api/blog-taxonomy.api', () => taxonomy);

const seoApi = vi.hoisted(() => ({
  getSeoMetadata: vi.fn<(target: string, id: string) => Promise<AdminSeoMetadata>>(),
  saveSeoMetadata: vi.fn(),
}));
vi.mock('@/features/seo/api/seo.api', () => seoApi);

const tabs = vi.hoisted(() => ({ openPendingTab: vi.fn<() => PendingTab | null>() }));
vi.mock('@/lib/open-tab', () => tabs);

// The real picker and editor are tested on their own; here plain stand-ins hold the values.
vi.mock('@/components/pickers/media-picker', async () => {
  const samples = await import('@/test/blog-samples');
  return {
    MediaField: ({ label, value, onChange }: MediaFieldProps): JSX.Element => (
      <div role="group" aria-label={label}>
        <span>{value === null ? 'No file' : value.altText}</span>
        <button
          type="button"
          onClick={() => {
            onChange(samples.WINTER_IMAGE);
          }}
        >
          Choose {label}
        </button>
      </div>
    ),
  };
});
vi.mock('@/components/rich-text', () => ({
  RichTextField: ({ name, label }: { name: string; label: string }): JSX.Element => {
    const { control } = useFormContext();
    const { field } = useController({ control, name });
    return (
      <label>
        {label}
        <textarea
          value={typeof field.value === 'string' ? field.value : ''}
          onChange={(event) => {
            field.onChange(event.target.value);
          }}
        />
      </label>
    );
  },
}));

const UPDATED_AT = '2026-12-04T10:00:00.000Z';
const SAVED_AT = '2026-12-05T10:00:00.000Z';
const OTHER_POST_ID = '01900000-0000-7000-8000-000000000102';
const THIRD_POST_ID = '01900000-0000-7000-8000-000000000103';

function apiError(status: number, code: ApiError['code'], message: string): ApiError {
  return new ApiError({ status, code, message, requestId: 'req-8' });
}

function renderEdit(
  permissions: PermissionKey[] = ['blog.manage'],
): ReturnType<typeof renderInPanel> {
  return renderInPanel(<EditBlogPostScreen postId={WINTER_POST_ID} />, { permissions });
}

function successToasts(): string[] {
  return currentToasts()
    .filter((item) => item.kind === 'success')
    .map((item) => item.message);
}

function actionButton(name: string): HTMLElement {
  return within(screen.getByRole('group', { name: 'Status actions' })).getByRole('button', {
    name,
  });
}

/** A draft that still lacks what publishing needs, unless given. */
function draft(overrides: Partial<AdminBlogPost> = {}): AdminBlogPost {
  return sampleBlogPost({ status: 'DRAFT', publishedAt: null, ...overrides });
}

beforeEach(() => {
  memoryRouter.reset(`/blog/posts/${WINTER_POST_ID}`);
  toast.clear();
  for (const mock of [...Object.values(api), ...Object.values(taxonomy)]) {
    if (typeof mock === 'function' && 'mockReset' in mock) {
      mock.mockReset();
    }
  }
  api.getBlogPost.mockResolvedValue(draft());
  api.listBlogPosts.mockImplementation((params) =>
    Promise.resolve(
      blogPostsPage(
        [
          sampleBlogPostSummary(),
          sampleBlogPostSummary({ id: OTHER_POST_ID, slug: 'how-to-start', title: 'How to start' }),
          sampleBlogPostSummary({
            id: THIRD_POST_ID,
            slug: 'new-ideas',
            title: 'New ideas',
            status: 'DRAFT',
          }),
        ],
        params,
      ),
    ),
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
    Promise.resolve(taxonomyPage([sampleBlogAuthor()], params)),
  );
  taxonomy.listBlogTags.mockImplementation((params) =>
    Promise.resolve(taxonomyPage([sampleBlogTag()], params)),
  );
  seoApi.getSeoMetadata.mockReset().mockResolvedValue(
    sampleSeoMetadata({
      entityType: 'blog-post',
      entityId: WINTER_POST_ID,
      label: 'Ten winter games',
    }),
  );
});

describe('a new post', () => {
  it('is created as a draft with every field, and opens in the editor', async () => {
    api.createBlogPost.mockResolvedValue(draft({ id: OTHER_POST_ID }));
    const user = renderInPanel(<NewBlogPostScreen />, { permissions: ['blog.manage'] });
    await user.type(screen.getByLabelText('Title (required)'), 'Ten winter games');
    expect(screen.getByLabelText('Slug (required)')).toHaveProperty('value', 'ten-winter-games');
    await user.type(screen.getByLabelText('Excerpt'), 'Snowy games.');
    await user.type(screen.getByLabelText('Content'), '<p>Hello.</p>');
    await user.click(screen.getByRole('button', { name: 'Choose Featured image' }));
    const author = screen.getByRole('combobox', { name: 'Author' });
    await within(author).findByRole('option', { name: 'Maya Writer' });
    await user.selectOptions(author, MAYA_AUTHOR_ID);
    const category = screen.getByRole('combobox', { name: 'Category' });
    await within(category).findByRole('option', { name: 'Guides' });
    await user.selectOptions(category, GUIDES_CATEGORY_ID);
    await user.click(await screen.findByRole('checkbox', { name: 'Tips' }));
    await user.click(screen.getByRole('button', { name: 'Create post' }));
    await waitFor(() => {
      expect(memoryRouter.push).toHaveBeenCalledWith(`/blog/posts/${OTHER_POST_ID}`);
    });
    expect(api.createBlogPost).toHaveBeenCalledWith({
      title: 'Ten winter games',
      slug: 'ten-winter-games',
      excerpt: 'Snowy games.',
      contentHtml: '<p>Hello.</p>',
      featuredMediaId: WINTER_IMAGE.id,
      authorId: MAYA_AUTHOR_ID,
      blogCategoryId: GUIDES_CATEGORY_ID,
      tagIds: [TIPS_TAG_ID],
      relatedPostIds: [],
    });
  });

  it('refuses a slug the blog uses itself, and shows a slug another post uses on the field', async () => {
    api.createBlogPost.mockRejectedValue(
      apiError(409, 'SLUG_TAKEN', 'Another post uses this slug.'),
    );
    const user = renderInPanel(<NewBlogPostScreen />, { permissions: ['blog.manage'] });
    await user.type(screen.getByLabelText('Title (required)'), 'Category');
    await user.click(screen.getByRole('button', { name: 'Create post' }));
    expect(
      await screen.findByText('The blog uses this address itself. Choose another slug.'),
    ).toBeDefined();
    expect(api.createBlogPost).not.toHaveBeenCalled();
    const slug = screen.getByLabelText('Slug (required)');
    await user.clear(slug);
    await user.type(slug, 'winter');
    await user.click(screen.getByRole('button', { name: 'Create post' }));
    expect(await screen.findByText('Another post uses this slug.')).toBeDefined();
    expect(memoryRouter.push).not.toHaveBeenCalled();
  });
});

describe('editing a post', () => {
  it('opens read only for an SEO Manager, with only the SEO card to change (decision 0025)', async () => {
    renderEdit(['seo.manage']);
    expect(
      await screen.findByText(/You can change only the SEO fields of this post/),
    ).toBeDefined();
    expect(screen.getByLabelText('Title (required)')).toHaveProperty('readOnly', true);
    expect(screen.queryByRole('group', { name: 'Status actions' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Move to bin' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Revisions' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Add related posts/ })).toBeNull();
    expect(seoApi.getSeoMetadata).toHaveBeenCalledWith(
      'blog-post',
      WINTER_POST_ID,
      expect.anything(),
    );
    // The author, category and tag lists need blog.manage, so they are not asked for.
    expect(taxonomy.listBlogAuthors).not.toHaveBeenCalled();
    expect(taxonomy.listBlogCategories).not.toHaveBeenCalled();
    expect(taxonomy.listBlogTags).not.toHaveBeenCalled();
  });

  it('moves the post to the bin after asking, then opens the list with Undo in the toast', async () => {
    api.deleteBlogPost.mockResolvedValue(undefined);
    api.restoreBlogPost.mockResolvedValue(draft());
    const user = renderEdit();
    await user.click(await screen.findByRole('button', { name: 'Move to bin' }));
    const dialog = await screen.findByRole('alertdialog', {
      name: "Move 'Ten winter games' to the bin?",
    });
    await user.click(within(dialog).getByRole('button', { name: 'Move post to bin' }));
    await waitFor(() => {
      expect(memoryRouter.push).toHaveBeenCalledWith('/blog/posts');
    });
    expect(api.deleteBlogPost).toHaveBeenCalledWith(WINTER_POST_ID);
    const moved = currentToasts().find((item) => item.kind === 'success');
    expect(moved?.message).toBe(
      "'Ten winter games' moved to the bin. The website updates within a few seconds.",
    );
    if (moved?.kind === 'success') {
      moved.action?.onAction();
    }
    await waitFor(() => {
      expect(successToasts()).toContain("'Ten winter games' restored as a draft");
    });
    expect(api.restoreBlogPost).toHaveBeenCalledWith(WINTER_POST_ID);
  });

  it('loads the post with its reading time and table of contents, and saves against the version shown', async () => {
    api.updateBlogPost.mockResolvedValue(
      draft({ title: 'Eleven winter games', updatedAt: SAVED_AT }),
    );
    const user = renderEdit();
    expect(screen.getByText('Loading the post')).toBeDefined();
    const title = await screen.findByLabelText('Title (required)');
    expect(screen.getByRole('heading', { level: 1, name: 'Ten winter games' })).toBeDefined();
    expect(screen.getByText('4 minutes')).toBeDefined();
    const contents = screen.getByRole('list', { name: 'Table of contents' });
    expect(
      within(contents)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['Sledging', 'Hills']);
    expect(screen.getByRole('combobox', { name: 'Author' })).toHaveProperty(
      'value',
      MAYA_AUTHOR_ID,
    );
    await user.clear(title);
    await user.type(title, 'Eleven winter games');
    await user.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => {
      expect(api.updateBlogPost).toHaveBeenCalledWith(WINTER_POST_ID, {
        title: 'Eleven winter games',
        // A draft's slug follows its title.
        slug: 'eleven-winter-games',
        excerpt: 'Snowy games to play this month.',
        contentHtml: sampleBlogPost().contentHtml,
        featuredMediaId: WINTER_IMAGE.id,
        authorId: MAYA_AUTHOR_ID,
        blogCategoryId: NEWS_CATEGORY_ID,
        tagIds: [TIPS_TAG_ID],
        relatedPostIds: [],
        updatedAt: UPDATED_AT,
      });
    });
    expect(successToasts()).toEqual(['Post saved']);
    expect(screen.getByRole('link', { name: 'Revisions' }).getAttribute('href')).toBe(
      `/blog/posts/${WINTER_POST_ID}/revisions`,
    );
  });

  it('chooses related posts from the others, in order, and removes one', async () => {
    api.updateBlogPost.mockResolvedValue(draft({ updatedAt: SAVED_AT }));
    const user = renderEdit();
    await user.click(await screen.findByRole('button', { name: 'Add related posts…' }));
    const picker = await screen.findByRole('dialog', { name: 'Add related posts' });
    const list = await within(picker).findByRole('list', { name: 'Matching posts' });
    // A post cannot be its own related post.
    expect(within(list).queryByText('Ten winter games')).toBeNull();
    await user.click(within(list).getByRole('button', { name: 'Add New ideas' }));
    await user.click(within(list).getByRole('button', { name: 'Add How to start' }));
    expect(within(list).getByRole('button', { name: 'New ideas added' })).toHaveProperty(
      'disabled',
      true,
    );
    await user.click(within(picker).getByRole('button', { name: 'Done' }));
    await user.click(screen.getByRole('button', { name: 'Remove How to start' }));
    await user.click(screen.getByRole('button', { name: 'Add related posts…' }));
    const again = await screen.findByRole('dialog', { name: 'Add related posts' });
    await user.click(await within(again).findByRole('button', { name: 'Add How to start' }));
    await user.click(within(again).getByRole('button', { name: 'Done' }));
    await user.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => {
      expect(api.updateBlogPost).toHaveBeenCalledWith(
        WINTER_POST_ID,
        expect.objectContaining({ relatedPostIds: [THIRD_POST_ID, OTHER_POST_ID] }),
      );
    });
  });

  it('says so when the post does not exist', async () => {
    api.getBlogPost.mockRejectedValue(apiError(404, 'NOT_FOUND', 'Post not found.'));
    renderEdit();
    expect(await screen.findByRole('heading', { name: 'This post does not exist' })).toBeDefined();
  });
});

describe('publishing', () => {
  it('needs an author and a featured image on the saved post', async () => {
    api.getBlogPost.mockResolvedValue(
      draft({ author: null, featuredMediaId: null, featured: null }),
    );
    renderEdit();
    await screen.findByRole('group', { name: 'Status actions' });
    expect(actionButton('Publish')).toHaveProperty('disabled', true);
    expect(actionButton('Schedule…')).toHaveProperty('disabled', true);
    expect(actionButton('Preview (opens in a new tab)')).toHaveProperty('disabled', false);
    const needs = screen.getByText('To publish, add an author and a featured image, then save.');
    expect(actionButton('Publish').getAttribute('aria-describedby')).toBe(needs.id);
  });

  it('names only what is missing', async () => {
    api.getBlogPost.mockResolvedValue(draft({ featuredMediaId: null, featured: null }));
    renderEdit();
    expect(await screen.findByText('To publish, add a featured image, then save.')).toBeDefined();
    expect(actionButton('Publish')).toHaveProperty('disabled', true);
  });

  it('publishes after asking once the post has both, and shows its new status', async () => {
    api.publishBlogPost.mockResolvedValue(sampleBlogPost({ updatedAt: SAVED_AT }));
    const user = renderEdit();
    await screen.findByRole('group', { name: 'Status actions' });
    expect(screen.queryByText(/To publish, add/)).toBeNull();
    await user.click(actionButton('Publish'));
    const dialog = await screen.findByRole('alertdialog', { name: "Publish 'Ten winter games'?" });
    await user.click(within(dialog).getByRole('button', { name: 'Publish post' }));
    await waitFor(() => {
      expect(screen.getByText('Live at /blog/ten-winter-games.')).toBeDefined();
    });
    expect(api.publishBlogPost).toHaveBeenCalledWith(WINTER_POST_ID, { updatedAt: UPDATED_AT });
    expect(successToasts()).toEqual(['Post published. The website updates within a few seconds.']);
    expect(
      screen.getByRole('link', { name: 'View on site (opens in a new tab)' }).getAttribute('href'),
    ).toBe('https://site.example.test/blog/ten-winter-games');
  });

  it('loads the latest version when someone else saved meanwhile', async () => {
    api.publishBlogPost.mockRejectedValue(apiError(409, 'STALE_UPDATE', 'Changed meanwhile.'));
    const user = renderEdit();
    await screen.findByRole('group', { name: 'Status actions' });
    api.getBlogPost.mockResolvedValue(draft({ title: 'Winter picks', updatedAt: SAVED_AT }));
    await user.click(actionButton('Publish'));
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Publish post' }));
    expect(
      await within(dialog).findByText(/Someone else changed this post meanwhile/),
    ).toBeDefined();
    expect(screen.getByLabelText('Title (required)')).toHaveProperty('value', 'Winter picks');
  });

  it('opens the website’s preview of the post with a fresh token in a new tab', async () => {
    const tab = { go: vi.fn<(url: string) => void>(), close: vi.fn<() => void>() };
    tabs.openPendingTab.mockReturnValue(tab);
    api.createBlogPostPreviewToken.mockResolvedValue({
      token: 'tok.en',
      expiresAt: '2026-12-16T10:15:00.000Z',
    });
    const user = renderEdit();
    await user.click(await screen.findByRole('button', { name: 'Preview (opens in a new tab)' }));
    await waitFor(() => {
      expect(tab.go).toHaveBeenCalledWith(
        `https://site.example.test/preview/blog/posts/${WINTER_POST_ID}?token=tok.en`,
      );
    });
    expect(api.createBlogPostPreviewToken).toHaveBeenCalledWith(WINTER_POST_ID);
  });
});
