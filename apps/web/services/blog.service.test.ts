// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  blogCategory,
  blogPost,
  blogPostListItem,
  previewBlogPost,
} from '@/test/fixtures/blog-post';

import {
  BLOG_PAGE_SIZE,
  getBlogCategory,
  getBlogPost,
  getBlogPostPreview,
  listBlogCategories,
  listBlogPosts,
} from './blog.service';

vi.mock('@/lib/config', () => ({
  getConfig: () => ({ apiInternalUrl: 'http://api.internal:4000' }),
}));
vi.mock('#api-base-url', () => import('./api-base-url.server'));

type FetchCall = [url: string, init: { cache?: string; next?: { tags: string[] } }];

const POST_ID = '01900000-0000-7000-8000-000000000002';
const LIST_META = { page: 1, pageSize: BLOG_PAGE_SIZE, total: 1, totalPages: 1 };

function answer(body: unknown, status = 200) {
  const fetchMock = vi.fn<(...args: FetchCall) => Promise<Response>>(() =>
    Promise.resolve(Response.json(body, { status })),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function lastCall(fetchMock: ReturnType<typeof answer>): FetchCall {
  return fetchMock.mock.calls.at(-1) ?? ['', {}];
}

function apiError(code: string): { error: { code: string; message: string; requestId: string } } {
  return { error: { code, message: 'No', requestId: 'r1' } };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the blog lists', () => {
  it('reads a page of posts under the blog tag', async () => {
    const fetchMock = answer({ data: [blogPostListItem()], meta: LIST_META });
    expect((await listBlogPosts({ page: 2 })).data).toHaveLength(1);
    const [url, init] = lastCall(fetchMock);
    expect(url).toBe('http://api.internal:4000/v1/blog/posts?page=2&pageSize=12');
    expect(init.next?.tags).toEqual(['blog']);
  });

  it('reads a category’s posts under its own tag too', async () => {
    const fetchMock = answer({ data: [], meta: { ...LIST_META, total: 0, totalPages: 0 } });
    await listBlogPosts({ category: 'guides', page: 1 });
    const [url, init] = lastCall(fetchMock);
    expect(url).toBe('http://api.internal:4000/v1/blog/posts?category=guides&page=1&pageSize=12');
    expect(init.next?.tags).toEqual(['blog', 'blog-category:guides']);
  });

  it('reads the categories with posts', async () => {
    const fetchMock = answer({ data: [blogCategory()] });
    expect(await listBlogCategories()).toEqual([blogCategory()]);
    expect(lastCall(fetchMock)[1].next?.tags).toEqual(['blog']);
  });
});

describe('a blog post', () => {
  it('is read by slug under its own tag, the blog and seo', async () => {
    const fetchMock = answer({ data: blogPost() });
    expect(await getBlogPost('speedrun-tips')).toEqual(blogPost());
    const [url, init] = lastCall(fetchMock);
    expect(url).toBe('http://api.internal:4000/v1/blog/posts/speedrun-tips');
    expect(init.next?.tags).toEqual(['blog-post:speedrun-tips', 'blog', 'seo']);
  });

  it('is null for a hidden post, a non-slug and a reserved word, asking the API only once', async () => {
    const fetchMock = answer(apiError('NOT_FOUND'), 404);
    expect(await getBlogPost('a-draft')).toBeNull();
    expect(await getBlogPost('Upper')).toBeNull();
    expect(await getBlogPost('category')).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('a category is read under its own tag and the blog', async () => {
    const fetchMock = answer({ data: blogCategory({ postsCount: 0 }) });
    expect(await getBlogCategory('guides')).toMatchObject({ postsCount: 0 });
    const [url, init] = lastCall(fetchMock);
    expect(url).toBe('http://api.internal:4000/v1/blog/categories/guides');
    expect(init.next?.tags).toEqual(['blog-category:guides', 'blog']);
  });
});

describe('a blog post preview', () => {
  it('reads the post with the token, never from the cache', async () => {
    const fetchMock = answer({ data: previewBlogPost() });
    expect(await getBlogPostPreview(POST_ID, 'tok')).toMatchObject({
      kind: 'item',
      item: { status: 'DRAFT', publishedAt: null },
    });
    const [url, init] = lastCall(fetchMock);
    expect(url).toBe(`http://api.internal:4000/v1/preview/blog/posts/${POST_ID}?token=tok`);
    expect(init.cache).toBe('no-store');
  });

  it('is expired for a refused token and not found for a deleted post', async () => {
    answer(apiError('FORBIDDEN'), 403);
    expect(await getBlogPostPreview(POST_ID, 'old')).toEqual({ kind: 'expired' });
    answer(apiError('NOT_FOUND'), 404);
    expect(await getBlogPostPreview(POST_ID, 'tok')).toEqual({ kind: 'not-found' });
  });
});
