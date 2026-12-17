/**
 * P4-FE-09: the blog. A category with thirteen posts pages its list (twelve, then one, then 404); a
 * published post renders with its "On this page" links, author, reading time and `BlogPosting` JSON-LD; a
 * draft and a scheduled post are 404 at their address; a published post is in the blog sitemap; axe passes on
 * the list and on a post.
 */
import { randomUUID } from 'node:crypto';

import AxeBuilder from '@axe-core/playwright';
import { type APIRequestContext } from '@playwright/test';

import { refreshCaches, revalidateWebsiteTags } from './support/cache-refresh';
import { expect, test } from './support/csp-test';
import { withClient } from './support/database';

/** The one project these tests run in: they change shared data. */
const ONLY_PROJECT = 'Desktop Chromium';

const SUFFIX = randomUUID().slice(0, 8);
const CATEGORY = { slug: `blog-test-${SUFFIX}`, name: `Test notes ${SUFFIX}` };

const POST_HTML =
  '<h2>Pick the right kart</h2><p>Light karts turn fast.</p>' +
  '<h3>Tyres and grip</h3><p>Soft tyres grip.</p><h2>Practise</h2><p>Every day.</p>';
const POST_TOC = [
  { level: 2, text: 'Pick the right kart', anchor: 'pick-the-right-kart' },
  { level: 3, text: 'Tyres and grip', anchor: 'tyres-and-grip' },
  { level: 2, text: 'Practise', anchor: 'practise' },
];

type PostRow = { slug: string; title: string };

let categoryId = '';
let authorId = '';

async function insertPost(
  status: 'PUBLISHED' | 'DRAFT' | 'SCHEDULED',
  options: { index?: number; html?: string } = {},
): Promise<PostRow> {
  const id = randomUUID().slice(0, 8);
  const slug = `blog-post-${SUFFIX}-${id}`;
  const title = `Test post ${SUFFIX} ${id}`;
  await withClient(async (client) => {
    await client.query(
      `insert into blog_posts (id, slug, title, excerpt, content_html, table_of_contents, reading_time_minutes,
         author_id, blog_category_id, status, published_at, scheduled_publish_at, updated_at)
       values (uuidv7(), $1, $2, 'A short excerpt.', $3, $4::jsonb, 7, $5, $6, $7::content_status,
         case when $7 = 'PUBLISHED' then now() - make_interval(mins => $8) end,
         case when $7 = 'SCHEDULED' then now() + interval '7 days' end, now())`,
      [
        slug,
        title,
        options.html ?? POST_HTML,
        JSON.stringify(POST_TOC),
        authorId,
        categoryId,
        status,
        options.index ?? 0,
      ],
    );
  });
  return { slug, title };
}

async function refreshBlog(request: APIRequestContext): Promise<void> {
  await revalidateWebsiteTags(request, ['blog', `blog-category:${CATEGORY.slug}`]);
}

test.describe('Blog', () => {
  // eslint-disable-next-line no-empty-pattern -- Playwright gives testInfo only after the fixtures argument
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name !== ONLY_PROJECT, `${ONLY_PROJECT} only.`);
  });

  test.beforeAll(async () => {
    await withClient(async (client) => {
      const category = await client.query<{ id: string }>(
        `insert into blog_categories (id, slug, name, description, updated_at)
         values (uuidv7(), $1, $2, 'Notes from the test run.', now()) returning id`,
        [CATEGORY.slug, CATEGORY.name],
      );
      categoryId = category.rows[0]?.id ?? '';
      const author = await client.query<{ id: string }>(
        `insert into blog_authors (id, slug, name, bio, updated_at)
         values (uuidv7(), $1, 'Test Writer', 'Writes the test posts.', now()) returning id`,
        [`writer-${SUFFIX}`],
      );
      authorId = author.rows[0]?.id ?? '';
    });
  });

  test.afterAll(async () => {
    await withClient(async (client) => {
      await client.query(`delete from blog_posts where blog_category_id = $1`, [categoryId]);
      await client.query(`delete from blog_categories where id = $1`, [categoryId]);
      await client.query(`delete from blog_authors where id = $1`, [authorId]);
    });
  });

  test('a category pages its posts, twelve to a page, and a page past the last is 404', async ({
    page,
    request,
  }) => {
    const posts: PostRow[] = [];
    for (let index = 0; index < 13; index += 1) {
      posts.push(await insertPost('PUBLISHED', { index: index + 1 }));
    }
    await refreshBlog(request);

    const first = await page.goto(`/blog/category/${CATEGORY.slug}`);
    expect(first?.status()).toBe(200);
    await expect(
      page.getByRole('heading', { level: 1, name: `${CATEGORY.name} posts` }),
    ).toBeVisible();
    await expect(page.locator('main article')).toHaveCount(12);
    // Newest first: the post published one minute ago leads.
    await expect(page.locator('main article').first()).toContainText(posts[0]?.title ?? '');
    await expect(page.locator('main article').first()).toContainText('7 min read');
    await expect(
      page.getByRole('navigation', { name: 'Blog categories' }).getByText(CATEGORY.name),
    ).toHaveAttribute('aria-current', 'page');

    await page.getByRole('link', { name: /next/i }).click();
    await expect(page).toHaveURL(new RegExp(`/blog/category/${CATEGORY.slug}\\?page=2$`));
    await expect(page.locator('main article')).toHaveCount(1);
    await expect(page.locator('main article')).toContainText(posts[12]?.title ?? '');

    expect((await request.get(`/blog/category/${CATEGORY.slug}?page=3`)).status()).toBe(404);

    // The blog's own list shows the newest post and links the category.
    await page.goto('/blog');
    await expect(page.getByRole('heading', { level: 1, name: 'Blog' })).toBeVisible();
    await expect(page.getByRole('link', { name: posts[0]?.title ?? '' })).toBeVisible();
    await expect(
      page.getByRole('navigation', { name: 'Blog categories' }).getByRole('link', {
        name: CATEGORY.name,
      }),
    ).toHaveAttribute('href', `/blog/category/${CATEGORY.slug}`);
  });

  test('a published post renders with its contents, author and BlogPosting JSON-LD', async ({
    page,
    request,
  }) => {
    const post = await insertPost('PUBLISHED');
    await refreshBlog(request);
    const response = await page.goto(`/blog/${post.slug}`);
    expect(response?.status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1, name: post.title })).toBeVisible();
    await expect(page.getByText('By Test Writer')).toBeVisible();
    await expect(
      page.locator('main header').getByText('7 min read', { exact: true }),
    ).toBeVisible();
    await expect(page.getByRole('complementary', { name: 'About the author' })).toContainText(
      'Writes the test posts.',
    );

    const toc = page.getByRole('navigation', { name: 'On this page' });
    await expect(toc.getByRole('link')).toHaveCount(3);
    for (const entry of POST_TOC) {
      await expect(page.locator(`main h${String(entry.level)}#${entry.anchor}`)).toHaveCount(1);
    }
    await toc.getByRole('link', { name: 'Practise' }).click();
    await expect(page).toHaveURL(/#practise$/);
    await expect(page.locator('h2#practise')).toBeInViewport();

    const jsonLd = await page.locator('script[type="application/ld+json"]').allTextContents();
    const posting = jsonLd.find((text) => text.includes('"BlogPosting"')) ?? '';
    expect(posting).toContain(`"headline":"${post.title}"`);
    expect(posting).toContain('"name":"Test Writer"');
    await expect(page.locator('meta[property="og:type"]')).toHaveAttribute('content', 'article');
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      new RegExp(`/blog/${post.slug}$`),
    );
  });

  test('a published post is listed in the blog sitemap', async ({ request }) => {
    const post = await insertPost('PUBLISHED');
    await refreshCaches(request, ['seo']);
    await refreshBlog(request);
    const index = await (await request.get('/sitemap.xml')).text();
    const blogFile = /<loc>[^<]*(\/sitemaps\/blog(?:-1)?\.xml)<\/loc>/.exec(index)?.[1];
    expect(blogFile, 'the index lists the blog file').toBeDefined();
    const urls = await (await request.get(blogFile ?? '')).text();
    expect(urls).toContain(`/blog/${post.slug}</loc>`);
  });

  test('a draft and a scheduled post are 404 at their addresses', async ({ request }) => {
    const draft = await insertPost('DRAFT');
    const scheduled = await insertPost('SCHEDULED');
    expect((await request.get(`/blog/${draft.slug}`)).status()).toBe(404);
    expect((await request.get(`/blog/${scheduled.slug}`)).status()).toBe(404);
    expect((await request.get('/blog/category/no-such-blog-category')).status()).toBe(404);
  });

  test('the list and a post pass axe', async ({ page, request }) => {
    const post = await insertPost('PUBLISHED');
    await refreshBlog(request);
    for (const path of ['/blog', `/blog/category/${CATEGORY.slug}`, `/blog/${post.slug}`]) {
      await page.goto(path);
      await expect(page.locator('main h1')).toBeVisible();
      const results = await new AxeBuilder({ page }).include('main').analyze();
      expect(results.violations, path).toEqual([]);
    }
  });
});
