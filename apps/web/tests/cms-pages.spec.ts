/**
 * P4-FE-08: CMS pages at `/{slug}`. A published page renders with its breadcrumb, title, last update and
 * text, and its metadata comes from its SEO values; a draft is a 404 at its address; an edit shows after the
 * page's cache tag is refreshed; the website's own first-level paths are never served by this route. The
 * preview with a refused token shows the expired-link page; a preview with a real token, opened from the
 * admin panel, is an end-to-end journey (`tests/e2e`).
 */
import { randomUUID } from 'node:crypto';

import { revalidateWebsiteTags } from './support/cache-refresh';
import { expect, test } from './support/csp-test';
import { withClient } from './support/database';

/** The one project these tests run in: they change shared data. */
const ONLY_PROJECT = 'Desktop Chromium';

type TestPage = { id: string; slug: string; title: string };

const created: string[] = [];

async function insertPage(
  status: 'PUBLISHED' | 'DRAFT',
  contentHtml: string,
  extra: { isIndexable?: boolean } = {},
): Promise<TestPage> {
  const suffix = randomUUID().slice(0, 8);
  const slug = `cms-test-${suffix}`;
  const title = `Test page ${suffix}`;
  const id = await withClient(async (client) => {
    const result = await client.query<{ id: string }>(
      `insert into content_pages (id, slug, title, content_html, status, is_indexable, published_at, updated_at)
       values (uuidv7(), $1, $2, $3, $4::content_status, $5, case when $4 = 'PUBLISHED' then now() end, now())
       returning id`,
      [slug, title, contentHtml, status, extra.isIndexable ?? true],
    );
    return result.rows[0]?.id ?? '';
  });
  created.push(id);
  return { id, slug, title };
}

test.describe('CMS pages', () => {
  // eslint-disable-next-line no-empty-pattern -- Playwright gives testInfo only after the fixtures argument
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name !== ONLY_PROJECT, `${ONLY_PROJECT} only.`);
  });

  test.afterAll(async () => {
    await withClient(async (client) => {
      await client.query(`delete from content_pages where id = any($1::uuid[])`, [created]);
    });
  });

  test('a published page renders with its breadcrumb, title, date, text and metadata', async ({
    page,
  }) => {
    const cms = await insertPage('PUBLISHED', '<h2>Who we are</h2><p>We make free games.</p>');
    const response = await page.goto(`/${cms.slug}`);
    expect(response?.status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1, name: cms.title })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toContainText('Home');
    await expect(page.getByText('We make free games.')).toBeVisible();
    await expect(page.locator('main time')).toHaveAttribute('datetime', /^\d{4}-/);
    await expect(page.locator('h2#who-we-are')).toBeVisible();
    // The API's SEO values: the site's title pattern, the text as the description, its own canonical.
    await expect(page).toHaveTitle(new RegExp(cms.title));
    await expect(page.locator('meta[name="description"]')).toHaveAttribute(
      'content',
      /We make free games\./,
    );
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      new RegExp(`/${cms.slug}$`),
    );
    const jsonLd = await page.locator('script[type="application/ld+json"]').allTextContents();
    expect(jsonLd.some((text) => text.includes('BreadcrumbList'))).toBe(true);
  });

  test('a draft is a 404 at its address', async ({ request }) => {
    const draft = await insertPage('DRAFT', '<p>Not yet.</p>');
    expect((await request.get(`/${draft.slug}`)).status()).toBe(404);
  });

  test('an edit shows once the page’s cache tag is refreshed', async ({ page, request }) => {
    const cms = await insertPage('PUBLISHED', '<p>First words.</p>');
    await page.goto(`/${cms.slug}`);
    await expect(page.getByText('First words.')).toBeVisible();

    await withClient(async (client) => {
      await client.query(
        `update content_pages set content_html = '<p>Second words.</p>', updated_at = now() where id = $1`,
        [cms.id],
      );
    });
    // Cached: the old text stays until the API's refresh (here called directly) lands.
    await page.reload();
    await expect(page.getByText('First words.')).toBeVisible();
    await revalidateWebsiteTags(request, [`page:${cms.slug}`]);
    await page.reload();
    await expect(page.getByText('Second words.')).toBeVisible();
  });

  test('the website’s own first-level paths are never CMS pages', async ({ request }) => {
    // `admin` and `api` have no folder in the website; reserved, they are 404 without asking the API.
    for (const path of ['/admin', '/api', '/preview', '/internal']) {
      expect((await request.get(path)).status(), path).toBe(404);
    }
    // A folder of the website still answers as itself.
    expect((await request.get('/new-games')).status()).toBe(200);
  });

  test('a preview link with a refused token shows the expired-link page, never indexed', async ({
    page,
    request,
  }) => {
    const draft = await insertPage('DRAFT', '<p>Secret draft.</p>');
    await page.goto(`/preview/pages/${draft.id}?token=not-a-real-token`);
    await expect(
      page.getByRole('heading', { level: 1, name: 'This preview link has expired' }),
    ).toBeVisible();
    await expect(page.getByText('Secret draft.')).toHaveCount(0);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
    expect((await request.get(`/preview/pages/not-an-id?token=x`)).status()).toBe(404);
  });
});
