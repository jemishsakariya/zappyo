/**
 * P4-BE-08: the blog against a real database — categories, tags and authors (slugs, the category's moved
 * address, deletes refused while posts use them); posts with the page model (draft, revisions, publish,
 * unpublish, stale-edit check, audit), the reading time and table of contents, checked references and the
 * shared hostile rich-text set; the public list with its filters, the post page with related posts and its
 * `seo` block, the categories; the draft preview; cache refreshes; permission refusals. P8-BE-15: the bin and
 * restore.
 */
import { randomBytes } from 'node:crypto';

import { findUnsafeRichText, HOSTILE_RICH_TEXT } from '@zappyo/test-fixtures';
import {
  AdminBlogAuthorSchema,
  AdminBlogCategorySchema,
  AdminBlogPostSchema,
  AdminBlogPostSummarySchema,
  AdminBlogTagSchema,
  ContentPreviewTokenSchema,
  ContentRevisionSummarySchema,
  dataOf,
  ErrorBodySchema,
  listOf,
  PreviewBlogPostSchema,
  PublicBlogCategorySchema,
  PublicBlogPostListItemSchema,
  PublicBlogPostSchema,
  SUPER_ADMIN_ROLE_KEY,
  type AdminBlogAuthor,
  type AdminBlogCategory,
  type AdminBlogPost,
  type AdminBlogTag,
} from '@zappyo/validation';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { z } from 'zod';

import { buildTestApp, type TestApp } from '#test/helpers/build-test-app.js';
import { loginAsAdmin, type SignedInAdmin } from '#test/helpers/login-as-admin.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';

import { createManualClock } from '../../common/time/clock.js';

const database = useTestDatabase();
const redis = useTestRedis();
const STORAGE_ENV = inject('storageEnv');
const clock = createManualClock(new Date());

const PostBody = dataOf(AdminBlogPostSchema);
const PostsBody = listOf(AdminBlogPostSummarySchema);
const CategoryBody = dataOf(AdminBlogCategorySchema);
const CategoriesBody = listOf(AdminBlogCategorySchema);
const TagBody = dataOf(AdminBlogTagSchema);
const AuthorBody = dataOf(AdminBlogAuthorSchema);
const RevisionsBody = listOf(ContentRevisionSummarySchema);
const PublicListBody = listOf(PublicBlogPostListItemSchema);
const PublicPostBody = dataOf(PublicBlogPostSchema);
const PublicCategoriesBody = dataOf(z.array(PublicBlogCategorySchema));
const PublicCategoryBody = dataOf(PublicBlogCategorySchema);
const TokenBody = dataOf(ContentPreviewTokenSchema);
const PreviewBody = dataOf(PreviewBlogPostSchema);

let testApp: TestApp;
let admin: SignedInAdmin;

beforeAll(async () => {
  testApp = await buildTestApp({
    database: database.client,
    redis,
    environment: STORAGE_ENV,
    clock,
  });
  admin = await loginAsAdmin(database.client, { roleKeys: [SUPER_ADMIN_ROLE_KEY] });
});

beforeEach(() => {
  testApp.cacheRefreshes.length = 0;
});

afterAll(async () => {
  await testApp.close();
});

function unique(): string {
  return randomBytes(5).toString('hex');
}

function send(
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  url: string,
  payload?: object,
  as = admin,
) {
  return testApp.app.inject({
    method,
    url,
    cookies: as.cookies,
    headers: method === 'GET' ? {} : as.writeHeaders,
    ...(payload === undefined ? {} : { payload }),
  });
}

function getPublic(url: string) {
  return testApp.app.inject({ method: 'GET', url });
}

function ok(response: Awaited<ReturnType<typeof send>>, status = 200) {
  expect(response.statusCode, response.body).toBe(status);
  return response;
}

function errorCode(response: Awaited<ReturnType<typeof send>>): string {
  return ErrorBodySchema.parse(response.json()).error.code;
}

async function createCategory(body: object = {}): Promise<AdminBlogCategory> {
  const response = ok(
    await send('POST', '/v1/admin/blog/categories', { name: `News ${unique()}`, ...body }),
    201,
  );
  return CategoryBody.parse(response.json()).data;
}

async function createTag(): Promise<AdminBlogTag> {
  const response = ok(await send('POST', '/v1/admin/blog/tags', { name: `Tips ${unique()}` }), 201);
  return TagBody.parse(response.json()).data;
}

async function createAuthor(body: object = {}): Promise<AdminBlogAuthor> {
  const response = ok(
    await send('POST', '/v1/admin/blog/authors', { name: `Writer ${unique()}`, ...body }),
    201,
  );
  return AuthorBody.parse(response.json()).data;
}

async function createPost(body: object = {}): Promise<AdminBlogPost> {
  const response = ok(
    await send('POST', '/v1/admin/blog/posts', { title: `Post ${unique()}`, ...body }),
    201,
  );
  return PostBody.parse(response.json()).data;
}

async function edit(post: AdminBlogPost, change: object): Promise<AdminBlogPost> {
  const response = ok(
    await send('PATCH', `/v1/admin/blog/posts/${post.id}`, {
      ...change,
      updatedAt: post.updatedAt,
    }),
  );
  return PostBody.parse(response.json()).data;
}

/** Publishes one second after the last publication, so "newest first" has an order to follow. */
async function publish(post: AdminBlogPost): Promise<AdminBlogPost> {
  clock.advance(1000);
  const response = ok(
    await send('POST', `/v1/admin/blog/posts/${post.id}/publish`, { updatedAt: post.updatedAt }),
  );
  return PostBody.parse(response.json()).data;
}

async function createPublished(body: object = {}): Promise<AdminBlogPost> {
  return publish(await createPost(body));
}

async function imageAsset(): Promise<{ id: string }> {
  const prefix = `media/2026/12/${unique()}/`;
  return database.client.mediaAsset.create({
    data: {
      kind: 'IMAGE',
      status: 'READY',
      storagePrefix: prefix,
      originalFileName: 'cover.png',
      mimeType: 'image/png',
      sizeBytes: 100n,
      checksumSha256: '',
      width: 1200,
      height: 630,
      altText: 'A cover',
      variants: [
        { format: 'webp', width: 1200, height: 630, sizeBytes: 100, key: `${prefix}w1200.webp` },
      ],
    },
    select: { id: true },
  });
}

async function publicList(query: string) {
  const response = ok(await getPublic(`/v1/blog/posts?${query}`));
  return PublicListBody.parse(response.json());
}

describe('blog categories, tags and authors', () => {
  it('creates a category with a slug from its name, lists it and logs it', async () => {
    const name = `Game News ${unique()}`;
    const category = await createCategory({ name, description: 'All the news', sortOrder: 3 });
    expect(category).toMatchObject({
      slug: name.toLowerCase().replaceAll(' ', '-'),
      description: 'All the news',
      sortOrder: 3,
      postsCount: 0,
    });
    const listed = CategoriesBody.parse(
      ok(await send('GET', `/v1/admin/blog/categories?q=${category.slug}`)).json(),
    );
    expect(listed.data.map((row) => row.id)).toEqual([category.id]);
    const logged = await database.client.auditLog.findFirst({
      where: { action: 'blog_categories.created', entityId: category.id },
    });
    expect(logged?.adminUserId).toBe(admin.adminUserId);
    expect(testApp.cacheRefreshes).toEqual([['blog', `blog-category:${category.slug}`]]);
  });

  it('moves a category’s address with a 301 on a new slug, and refuses a taken slug or a stale edit', async () => {
    const category = await createCategory();
    const taken = await createCategory();
    const clash = await send('PATCH', `/v1/admin/blog/categories/${category.id}`, {
      slug: taken.slug,
      updatedAt: category.updatedAt,
    });
    expect(clash.statusCode).toBe(409);
    expect(errorCode(clash)).toBe('SLUG_TAKEN');

    testApp.cacheRefreshes.length = 0;
    const newSlug = `moved-${unique()}`;
    const moved = CategoryBody.parse(
      ok(
        await send('PATCH', `/v1/admin/blog/categories/${category.id}`, {
          slug: newSlug,
          updatedAt: category.updatedAt,
        }),
      ).json(),
    ).data;
    expect(moved.slug).toBe(newSlug);
    expect(testApp.cacheRefreshes).toEqual([
      ['blog', `blog-category:${category.slug}`, `blog-category:${newSlug}`, 'seo'],
    ]);
    const redirect = await database.client.urlRedirect.findUnique({
      where: { fromPath: `/blog/category/${category.slug}` },
    });
    expect(redirect).toMatchObject({ toPath: `/blog/category/${newSlug}`, statusCode: 301 });

    const stale = await send('PATCH', `/v1/admin/blog/categories/${category.id}`, {
      name: 'Too late',
      updatedAt: category.updatedAt,
    });
    expect(stale.statusCode).toBe(409);
    expect(errorCode(stale)).toBe('STALE_UPDATE');

    // A new category at the old address takes it back from the automatic redirect.
    await createCategory({ slug: category.slug });
    expect(
      await database.client.urlRedirect.findUnique({
        where: { fromPath: `/blog/category/${category.slug}` },
      }),
    ).toBeNull();
  });

  it('refuses to delete a category a post uses, and deletes it once only a deleted post had it', async () => {
    const category = await createCategory();
    const post = await createPost({ blogCategoryId: category.id });
    const refused = await send('DELETE', `/v1/admin/blog/categories/${category.id}`);
    expect(refused.statusCode).toBe(422);
    expect(errorCode(refused)).toBe('BLOG_CATEGORY_HAS_POSTS');

    ok(await send('DELETE', `/v1/admin/blog/posts/${post.id}`), 204);
    ok(await send('DELETE', `/v1/admin/blog/categories/${category.id}`), 204);
    expect(
      await database.client.blogCategory.findUnique({ where: { id: category.id } }),
    ).toBeNull();
    const deletedPost = await database.client.blogPost.findUnique({ where: { id: post.id } });
    expect(deletedPost?.blogCategoryId).toBeNull();
  });

  it('edits and deletes a tag with its links to posts', async () => {
    const tag = await createTag();
    const post = await createPost({ tagIds: [tag.id] });
    const renamed = TagBody.parse(
      ok(
        await send('PATCH', `/v1/admin/blog/tags/${tag.id}`, {
          name: 'Renamed',
          updatedAt: tag.updatedAt,
        }),
      ).json(),
    ).data;
    expect(renamed).toMatchObject({ name: 'Renamed', slug: tag.slug, postsCount: 1 });
    expect(testApp.cacheRefreshes).toEqual([['blog']]);

    ok(await send('DELETE', `/v1/admin/blog/tags/${tag.id}`), 204);
    const reloaded = PostBody.parse(
      ok(await send('GET', `/v1/admin/blog/posts/${post.id}`)).json(),
    ).data;
    expect(reloaded.tags).toEqual([]);
  });

  it('checks an author’s avatar and admin, and refuses to delete an author with posts', async () => {
    const missing = '01a279cd-0000-7000-8000-000000000999';
    const badAvatar = await send('POST', '/v1/admin/blog/authors', {
      name: 'No avatar',
      avatarMediaId: missing,
    });
    expect(badAvatar.statusCode).toBe(400);
    const badAdmin = await send('POST', '/v1/admin/blog/authors', {
      name: 'No admin',
      adminUserId: missing,
    });
    expect(badAdmin.statusCode).toBe(400);

    const image = await imageAsset();
    const author = await createAuthor({
      bio: 'Plays everything.',
      avatarMediaId: image.id,
      adminUserId: admin.adminUserId,
    });
    expect(author.avatar?.url).toMatch(/w1200\.webp$/);
    expect(author.adminUserId).toBe(admin.adminUserId);

    await createPost({ authorId: author.id });
    const refused = await send('DELETE', `/v1/admin/blog/authors/${author.id}`);
    expect(refused.statusCode).toBe(422);
    expect(errorCode(refused)).toBe('BLOG_AUTHOR_HAS_POSTS');
  });
});

describe('writing posts', () => {
  it('creates a draft with revision 1, the reading time, the table of contents and an audit entry', async () => {
    const words = Array.from({ length: 450 }, (_, index) => `word${String(index)}`).join(' ');
    const post = await createPost({
      title: `Best Puzzle Games ${unique()}`,
      excerpt: 'Our picks.',
      contentHtml: `<h2>Why puzzles</h2><p>${words}</p><h3>Why puzzles</h3><h4>Quick &amp; easy</h4>`,
    });
    expect(post).toMatchObject({
      status: 'DRAFT',
      publishedAt: null,
      readingTimeMinutes: 3,
      revisionNumber: 1,
      updatedBy: { id: admin.adminUserId },
      tableOfContents: [
        { level: 2, text: 'Why puzzles', anchor: 'why-puzzles' },
        { level: 3, text: 'Why puzzles', anchor: 'why-puzzles-2' },
        { level: 4, text: 'Quick & easy', anchor: 'quick-easy' },
      ],
    });
    const logged = await database.client.auditLog.findFirst({
      where: { action: 'blog_posts.created', entityId: post.id },
    });
    expect(logged?.adminUserId).toBe(admin.adminUserId);
    expect(testApp.cacheRefreshes).toEqual([]);
  });

  it.each(['category', 'page'])('refuses the blog’s own address %s as a slug', async (slug) => {
    const response = await send('POST', '/v1/admin/blog/posts', { title: 'Nope', slug });
    expect(response.statusCode).toBe(400);
  });

  it('refuses missing references and a post related to itself', async () => {
    const missing = '01a279cd-0000-7000-8000-000000000999';
    for (const body of [
      { featuredMediaId: missing },
      { authorId: missing },
      { blogCategoryId: missing },
      { tagIds: [missing] },
      { relatedPostIds: [missing] },
    ]) {
      const response = await send('POST', '/v1/admin/blog/posts', { title: 'Refs', ...body });
      expect(response.statusCode, JSON.stringify(body)).toBe(400);
    }
    const post = await createPost();
    const self = await send('PATCH', `/v1/admin/blog/posts/${post.id}`, {
      relatedPostIds: [post.id],
      updatedAt: post.updatedAt,
    });
    expect(self.statusCode).toBe(400);
  });

  it('keeps a revision on every edit and restores an older one as the newest', async () => {
    const post = await createPost({ contentHtml: '<p>First</p>' });
    const second = await edit(post, { title: 'Second title', contentHtml: '<h2>Two</h2>' });
    expect(second).toMatchObject({ revisionNumber: 2, tableOfContents: [{ anchor: 'two' }] });
    const stale = await send('PATCH', `/v1/admin/blog/posts/${post.id}`, {
      title: 'Late',
      updatedAt: post.updatedAt,
    });
    expect(stale.statusCode).toBe(409);

    const revisions = RevisionsBody.parse(
      ok(await send('GET', `/v1/admin/blog/posts/${post.id}/revisions`)).json(),
    );
    expect(revisions.data.map((revision) => revision.revisionNumber)).toEqual([2, 1]);
    const first = revisions.data[1];
    const restored = PostBody.parse(
      ok(
        await send('POST', `/v1/admin/blog/posts/${post.id}/revisions/${first?.id ?? ''}/restore`, {
          updatedAt: second.updatedAt,
        }),
      ).json(),
    ).data;
    expect(restored).toMatchObject({
      title: post.title,
      contentHtml: '<p>First</p>',
      tableOfContents: [],
      revisionNumber: 3,
    });
  });

  it('stores the shared hostile rich-text set harmless in the post, its revisions and the public answer', async () => {
    let post = await createPost();
    for (const { name, html, mustKeep } of HOSTILE_RICH_TEXT) {
      post = await edit(post, { contentHtml: html });
      expect(findUnsafeRichText(post.contentHtml), name).toEqual([]);
      if (mustKeep !== undefined) {
        expect(post.contentHtml, name).toContain(mustKeep);
      }
    }
    const stored = await database.client.contentRevision.findMany({
      where: { entityType: 'BLOG_POST', entityId: post.id },
      select: { contentHtml: true },
    });
    expect(stored).toHaveLength(HOSTILE_RICH_TEXT.length + 1);
    for (const revision of stored) {
      expect(findUnsafeRichText(revision.contentHtml)).toEqual([]);
    }
    const published = await publish(post);
    const answer = PublicPostBody.parse(
      ok(await getPublic(`/v1/blog/posts/${published.slug}`)).json(),
    ).data;
    expect(findUnsafeRichText(answer.contentHtml)).toEqual([]);
  });

  it('lists posts with filters for the admin', async () => {
    const category = await createCategory();
    const tag = await createTag();
    const author = await createAuthor();
    const tagged = await createPost({ blogCategoryId: category.id, tagIds: [tag.id] });
    const byAuthor = await createPost({ blogCategoryId: category.id, authorId: author.id });
    const ids = async (query: string) =>
      PostsBody.parse(ok(await send('GET', `/v1/admin/blog/posts?${query}`)).json()).data.map(
        (row) => row.id,
      );
    expect(await ids(`blogCategoryId=${category.id}&sort=title`)).toHaveLength(2);
    expect(await ids(`blogTagId=${tag.id}`)).toEqual([tagged.id]);
    expect(await ids(`authorId=${author.id}`)).toEqual([byAuthor.id]);
    expect(await ids(`q=${tagged.slug}`)).toEqual([tagged.id]);
  });
});

describe('publishing', () => {
  it('publishes once, refreshes the blog pages, and unpublishing hides the post again', async () => {
    const category = await createCategory();
    const post = await createPost({ blogCategoryId: category.id });
    testApp.cacheRefreshes.length = 0;
    const published = await publish(post);
    expect(published.publishedAt).toBe(clock.now().toISOString());
    expect(testApp.cacheRefreshes).toEqual([
      ['blog', `blog-post:${post.slug}`, `blog-category:${category.slug}`, 'seo'],
    ]);
    const twice = await send('POST', `/v1/admin/blog/posts/${post.id}/publish`, {
      updatedAt: published.updatedAt,
    });
    expect(errorCode(twice)).toBe('INVALID_STATE_TRANSITION');

    const unpublished = PostBody.parse(
      ok(
        await send('POST', `/v1/admin/blog/posts/${post.id}/unpublish`, {
          updatedAt: published.updatedAt,
        }),
      ).json(),
    ).data;
    expect(unpublished).toMatchObject({
      status: 'UNPUBLISHED',
      publishedAt: published.publishedAt,
    });
    expect((await getPublic(`/v1/blog/posts/${post.slug}`)).statusCode).toBe(404);
  });

  it('leaves a 301 when a published post gets a new slug', async () => {
    const published = await createPublished();
    const newSlug = `renamed-${unique()}`;
    await edit(published, { slug: newSlug });
    const redirect = await database.client.urlRedirect.findUnique({
      where: { fromPath: `/blog/${published.slug}` },
    });
    expect(redirect).toMatchObject({ toPath: `/blog/${newSlug}`, statusCode: 301 });
  });

  it('frees the slug on delete and takes the post out of every related list', async () => {
    const gone = await createPost();
    const keeper = await createPost({ relatedPostIds: [gone.id] });
    ok(await send('DELETE', `/v1/admin/blog/posts/${gone.id}`), 204);
    expect((await send('GET', `/v1/admin/blog/posts/${gone.id}`)).statusCode).toBe(404);
    const reloaded = PostBody.parse(
      ok(await send('GET', `/v1/admin/blog/posts/${keeper.id}`)).json(),
    ).data;
    expect(reloaded.relatedPosts).toEqual([]);
    await createPost({ slug: gone.slug });
  });
});

describe('the bin (P8-BE-15)', () => {
  async function binned(body: object = {}): Promise<AdminBlogPost> {
    const post = await createPost(body);
    clock.advance(1000);
    ok(await send('DELETE', `/v1/admin/blog/posts/${post.id}`), 204);
    return post;
  }

  it('lists the posts in the bin, newest moved first, and keeps them out of the normal list', async () => {
    const marker = unique();
    const first = await binned({ title: `Bin ${marker} one` });
    const second = await binned({ title: `Bin ${marker} two` });
    const live = await createPost({ title: `Bin ${marker} live` });

    const bin = PostsBody.parse(
      ok(await send('GET', `/v1/admin/blog/posts?deleted=only&q=${marker}`)).json(),
    );
    expect(bin.data.map((post) => post.id)).toEqual([second.id, first.id]);
    expect(bin.data[0]?.deletedAt).toBe(clock.now().toISOString());
    expect(bin.meta.total).toBe(2);

    const listed = PostsBody.parse(
      ok(await send('GET', `/v1/admin/blog/posts?q=${marker}`)).json(),
    );
    expect(listed.data.map((post) => post.id)).toEqual([live.id]);
    expect(listed.data[0]?.deletedAt).toBeNull();
  });

  it('restores a published post as a draft with its tags, related list, revisions and SEO row, and an audit entry', async () => {
    const tag = await createTag();
    const other = await createPost();
    const post = await publish(
      await edit(await createPost({ tagIds: [tag.id], relatedPostIds: [other.id] }), {
        contentHtml: '<p>Second</p>',
      }),
    );
    await database.client.seoMetadata.create({
      data: { entityType: 'BLOG_POST', entityId: post.id, metaTitle: 'Kept' },
    });
    ok(await send('DELETE', `/v1/admin/blog/posts/${post.id}`), 204);
    testApp.cacheRefreshes.length = 0;

    const restored = PostBody.parse(
      ok(await send('POST', `/v1/admin/blog/posts/${post.id}/restore`)).json(),
    ).data;
    expect(restored).toMatchObject({
      id: post.id,
      slug: post.slug,
      status: 'DRAFT',
      scheduledPublishAt: null,
      deletedAt: null,
      revisionNumber: 2,
      tags: [{ id: tag.id }],
      relatedPosts: [{ id: other.id }],
    });
    expect(await database.client.seoMetadata.count({ where: { entityId: post.id } })).toBe(1);
    expect((await getPublic(`/v1/blog/posts/${post.slug}`)).statusCode).toBe(404);
    expect(testApp.cacheRefreshes).toEqual([['blog', `blog-post:${post.slug}`, 'seo']]);
    const logged = await database.client.auditLog.findFirst({
      where: { action: 'blog_posts.restored', entityId: post.id },
    });
    expect(logged?.adminUserId).toBe(admin.adminUserId);
    expect(logged?.details).toMatchObject({
      before: { status: 'PUBLISHED' },
      after: { status: 'DRAFT' },
    });
  });

  it('refuses to restore a post that is not in the bin (409) or does not exist (404)', async () => {
    const live = await createPost();
    const refused = await send('POST', `/v1/admin/blog/posts/${live.id}/restore`);
    expect(refused.statusCode).toBe(409);
    expect(errorCode(refused)).toBe('INVALID_STATE_TRANSITION');
    const missing = await send(
      'POST',
      '/v1/admin/blog/posts/01900000-0000-7000-8000-000000000000/restore',
    );
    expect(missing.statusCode).toBe(404);
  });

  it('refuses a restore whose slug a live post took meanwhile (409), and changes nothing', async () => {
    const post = await binned();
    await createPost({ slug: post.slug });
    const refused = await send('POST', `/v1/admin/blog/posts/${post.id}/restore`);
    expect(refused.statusCode).toBe(409);
    expect(ErrorBodySchema.parse(refused.json()).error).toMatchObject({
      code: 'SLUG_TAKEN',
      message:
        'Another post now uses this slug. Change that post’s slug first, then restore this one.',
    });
    const row = await database.client.blogPost.findUnique({ where: { id: post.id } });
    expect(row?.deletedAt).not.toBeNull();
    expect(
      await database.client.auditLog.count({
        where: { action: 'blog_posts.restored', entityId: post.id },
      }),
    ).toBe(0);
  });

  it('needs blog.manage, the permission that deletes a post, for the bin and a restore', async () => {
    const post = await binned();
    const seoManager = await loginAsAdmin(database.client, { permissions: ['seo.manage'] });
    expect(
      (await send('GET', '/v1/admin/blog/posts?deleted=only', undefined, seoManager)).statusCode,
    ).toBe(403);
    expect(
      (await send('POST', `/v1/admin/blog/posts/${post.id}/restore`, undefined, seoManager))
        .statusCode,
    ).toBe(403);
    const editor = await loginAsAdmin(database.client, { permissions: ['blog.manage'] });
    ok(await send('GET', '/v1/admin/blog/posts?deleted=only', undefined, editor));
    ok(await send('POST', `/v1/admin/blog/posts/${post.id}/restore`, undefined, editor));
  });
});

describe('the public blog', () => {
  it('lists published posts newest first, filtered by category and tag, and hides drafts', async () => {
    const category = await createCategory();
    const tag = await createTag();
    const older = await createPublished({ blogCategoryId: category.id, tagIds: [tag.id] });
    const newer = await createPublished({ blogCategoryId: category.id });
    const draft = await createPost({ blogCategoryId: category.id, tagIds: [tag.id] });

    const byCategory = await publicList(`category=${category.slug}`);
    expect(byCategory.data.map((row) => row.slug)).toEqual([newer.slug, older.slug]);
    expect(byCategory.meta.total).toBe(2);
    expect(byCategory.data[0]?.category).toEqual({ slug: category.slug, name: category.name });

    const byTag = await publicList(`tag=${tag.slug}`);
    expect(byTag.data.map((row) => row.slug)).toEqual([older.slug]);
    expect((await getPublic(`/v1/blog/posts/${draft.slug}`)).statusCode).toBe(404);
  });

  it('answers a post with its author, featured image, table of contents and seo block', async () => {
    const image = await imageAsset();
    const author = await createAuthor({ bio: 'Writes guides.', avatarMediaId: image.id });
    const tag = await createTag();
    const post = await createPublished({
      excerpt: 'A short guide.',
      contentHtml: '<h2>Start here</h2><p>Text</p>',
      featuredMediaId: image.id,
      authorId: author.id,
      tagIds: [tag.id],
    });
    const response = ok(await getPublic(`/v1/blog/posts/${post.slug}`));
    expect(response.headers['cache-control']).toBe('public, max-age=60');
    const body = PublicPostBody.parse(response.json()).data;
    expect(body).toMatchObject({
      slug: post.slug,
      excerpt: 'A short guide.',
      featuredImageAltText: 'A cover',
      author: { slug: author.slug, name: author.name, bio: 'Writes guides.' },
      tags: [{ slug: tag.slug, name: tag.name }],
      tableOfContents: [{ level: 2, text: 'Start here', anchor: 'start-here' }],
      readingTimeMinutes: 1,
      publishedAt: post.publishedAt,
    });
    expect(body.featuredImageUrl).toMatch(/w1200\.webp$/);
    expect(body.author?.avatarUrl).toMatch(/w1200\.webp$/);
    expect(body.seo.canonicalPath).toBe(`/blog/${post.slug}`);
    expect(body.seo.description).toBe('A short guide.');
  });

  it('shows the manual list’s published posts as related, else the newest of the same category', async () => {
    const category = await createCategory();
    const sameCategory = [];
    for (let index = 0; index < 4; index += 1) {
      sameCategory.push(await createPublished({ blogCategoryId: category.id }));
    }
    const manualDraft = await createPost();
    const manualPublished = await createPublished();

    const manual = await createPublished({
      blogCategoryId: category.id,
      relatedPostIds: [manualDraft.id, manualPublished.id],
    });
    const manualBody = PublicPostBody.parse(
      ok(await getPublic(`/v1/blog/posts/${manual.slug}`)).json(),
    ).data;
    expect(manualBody.relatedPosts.map((row) => row.slug)).toEqual([manualPublished.slug]);

    // Only drafts in the manual list: the newest three of the same category, without the post itself.
    const fallback = await createPublished({
      blogCategoryId: category.id,
      relatedPostIds: [manualDraft.id],
    });
    const fallbackBody = PublicPostBody.parse(
      ok(await getPublic(`/v1/blog/posts/${fallback.slug}`)).json(),
    ).data;
    expect(fallbackBody.relatedPosts.map((row) => row.slug)).toEqual([
      manual.slug,
      sameCategory[3]?.slug,
      sameCategory[2]?.slug,
    ]);

    const alone = await createPublished();
    const aloneBody = PublicPostBody.parse(
      ok(await getPublic(`/v1/blog/posts/${alone.slug}`)).json(),
    ).data;
    expect(aloneBody.relatedPosts).toEqual([]);
  });

  it('lists the categories with a published post and answers one category', async () => {
    const used = await createCategory({ sortOrder: 0 });
    const empty = await createCategory();
    await createPublished({ blogCategoryId: used.id });
    await createPost({ blogCategoryId: used.id });

    const listed = PublicCategoriesBody.parse(ok(await getPublic('/v1/blog/categories')).json());
    const slugs = listed.data.map((row) => row.slug);
    expect(slugs).toContain(used.slug);
    expect(slugs).not.toContain(empty.slug);
    expect(listed.data.find((row) => row.slug === used.slug)?.postsCount).toBe(1);

    const one = PublicCategoryBody.parse(
      ok(await getPublic(`/v1/blog/categories/${empty.slug}`)).json(),
    ).data;
    expect(one).toMatchObject({ slug: empty.slug, name: empty.name, postsCount: 0 });
    expect((await getPublic(`/v1/blog/categories/none-${unique()}`)).statusCode).toBe(404);
  });
});

describe('previewing a draft post', () => {
  it('answers the draft for a valid token, never cached, and refuses a page token or a lost permission', async () => {
    const editor = await loginAsAdmin(database.client, { permissions: ['blog.manage'] });
    const post = await createPost({ contentHtml: '<p>Soon</p>' });
    const issued = ok(
      await send('POST', `/v1/admin/blog/posts/${post.id}/preview-token`, {}, editor),
    );
    expect(issued.headers['cache-control']).toBe('no-store');
    const { token } = TokenBody.parse(issued.json()).data;
    const logged = await database.client.auditLog.findFirst({
      where: { action: 'blog_posts.preview_issued', entityId: post.id },
    });
    expect(JSON.stringify(logged)).not.toContain(token);

    const url = `/v1/preview/blog/posts/${post.id}?token=${encodeURIComponent(token)}`;
    const response = ok(await getPublic(url));
    expect(response.headers['cache-control']).toBe('no-store');
    expect(PreviewBody.parse(response.json()).data).toMatchObject({
      slug: post.slug,
      status: 'DRAFT',
      publishedAt: null,
      contentHtml: '<p>Soon</p>',
    });

    // A token for a page does not open a post.
    const page = await database.client.contentPage.create({
      data: { slug: `p-${unique()}`, title: 'A page' },
      select: { id: true },
    });
    const pageToken = TokenBody.parse(
      ok(await send('POST', `/v1/admin/pages/${page.id}/preview-token`, {})).json(),
    ).data.token;
    const pageUrl = `/v1/preview/blog/posts/${post.id}?token=${encodeURIComponent(pageToken)}`;
    expect((await getPublic(pageUrl)).statusCode).toBe(403);

    await database.client.adminUser.update({
      where: { id: editor.adminUserId },
      data: { isActive: false },
    });
    expect((await getPublic(url)).statusCode).toBe(403);
  });
});

describe('permissions', () => {
  it('needs blog.manage, which may also list media', async () => {
    const other = await loginAsAdmin(database.client, { permissions: ['pages.manage'] });
    for (const url of [
      '/v1/admin/blog/posts',
      '/v1/admin/blog/categories',
      '/v1/admin/blog/tags',
      '/v1/admin/blog/authors',
    ]) {
      expect((await send('GET', url, undefined, other)).statusCode, url).toBe(403);
    }
    expect((await send('POST', '/v1/admin/blog/posts', { title: 'Nope' }, other)).statusCode).toBe(
      403,
    );
    const editor = await loginAsAdmin(database.client, { permissions: ['blog.manage'] });
    expect((await send('GET', '/v1/admin/blog/posts', undefined, editor)).statusCode).toBe(200);
    expect((await send('GET', '/v1/admin/media', undefined, editor)).statusCode).toBe(200);
  });

  it('lets an SEO Manager read one post for its SEO card, and nothing more (decision 0025)', async () => {
    const post = await createPost();
    const seoManager = await loginAsAdmin(database.client, { permissions: ['seo.manage'] });
    const read = await send('GET', `/v1/admin/blog/posts/${post.id}`, undefined, seoManager);
    expect(read.statusCode).toBe(200);
    const attempts = await Promise.all([
      send('GET', '/v1/admin/blog/posts', undefined, seoManager),
      send(
        'PATCH',
        `/v1/admin/blog/posts/${post.id}`,
        { title: 'x', updatedAt: post.updatedAt },
        seoManager,
      ),
      send(
        'POST',
        `/v1/admin/blog/posts/${post.id}/publish`,
        { updatedAt: post.updatedAt },
        seoManager,
      ),
      send('POST', `/v1/admin/blog/posts/${post.id}/preview-token`, undefined, seoManager),
      send('DELETE', `/v1/admin/blog/posts/${post.id}`, undefined, seoManager),
    ]);
    expect(attempts.map((response) => response.statusCode)).toEqual([403, 403, 403, 403, 403]);
    const other = await loginAsAdmin(database.client, { permissions: ['pages.manage'] });
    expect(
      (await send('GET', `/v1/admin/blog/posts/${post.id}`, undefined, other)).statusCode,
    ).toBe(403);
  });
});
