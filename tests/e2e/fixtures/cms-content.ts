/**
 * Content and SEO in the end-to-end tests (P4-AD-17, P4-PL-04): CMS pages, blog authors and categories,
 * footer sections and redirects made for a test, removed again after it, and what the website's sitemaps
 * list. Rows are removed straight in PostgreSQL, as the admin panel's role matrix does, so nothing a test
 * made stays behind (the API's delete only marks a page or post deleted).
 */
import { expect, type Locator, type Page } from '@playwright/test';
import { csrfToken } from '@admin-tests/categories';
import { requiredEnv } from '@admin-tests/test-env';
import {
  AdminBlogAuthorSchema,
  AdminBlogCategorySchema,
  AdminNavigationMenuSchema,
  AdminPageSchema,
  dataOf,
  type AdminPage,
} from '@zappyo/validation';
import pg from 'pg';

import { ADMIN_TEST_ORIGIN } from './admin-accounts';
import { WEB_TEST_ORIGIN } from './website';

/** What each page's test made, by kind, to remove when it ends. */
type MadeKind = 'page' | 'post' | 'author' | 'blogCategory' | 'menu' | 'media' | 'redirectPath';

const madeBy = new WeakMap<Page, Map<MadeKind, Set<string>>>();

function remember(page: Page, kind: MadeKind, value: string): void {
  const kinds = madeBy.get(page) ?? new Map<MadeKind, Set<string>>();
  const values = kinds.get(kind) ?? new Set<string>();
  values.add(value);
  kinds.set(kind, values);
  madeBy.set(page, kinds);
}

/** Remembers a CMS page the test made in the panel, so it is removed after the test. */
export function trackTestPage(page: Page, pageId: string): void {
  remember(page, 'page', pageId);
}

/** Remembers a blog post the test made in the panel. */
export function trackTestPost(page: Page, postId: string): void {
  remember(page, 'post', postId);
}

/** Remembers a media file the test uploaded (deleted through the API, which also removes its files). */
export function trackTestMedia(page: Page, mediaId: string): void {
  remember(page, 'media', mediaId);
}

/** Remembers a redirect by its old path, and any redirect leading to it, so both are removed. */
export function trackTestRedirectPath(page: Page, path: string): void {
  remember(page, 'redirectPath', path);
}

/** The id at the end of the panel's address (`/pages/{id}`, `/blog/posts/{id}`). */
export function idFromPanelUrl(page: Page): string {
  return new URL(page.url()).pathname.split('/').pop() ?? '';
}

/** The headers every change through the admin API sends. */
async function adminHeaders(page: Page): Promise<Record<string, string>> {
  return { origin: ADMIN_TEST_ORIGIN, 'x-csrf-token': await csrfToken(page) };
}

/** A CMS page made through the API (a draft), removed after the test. */
export async function createTestPage(
  page: Page,
  body: { title: string; contentHtml: string },
): Promise<AdminPage> {
  const response = await page.request.post('/api/v1/admin/pages', {
    headers: await adminHeaders(page),
    data: body,
  });
  expect(response.status(), await response.text()).toBe(201);
  const created = dataOf(AdminPageSchema).parse(await response.json()).data;
  trackTestPage(page, created.id);
  return created;
}

/** Publishes a page through the API (the API refreshes the website). */
export async function publishTestPage(page: Page, created: AdminPage): Promise<void> {
  const response = await page.request.post(`/api/v1/admin/pages/${created.id}/publish`, {
    headers: await adminHeaders(page),
    data: { updatedAt: created.updatedAt },
  });
  expect(response.status(), await response.text()).toBe(200);
}

/** A blog author made through the API, removed after the test. */
export async function createTestAuthor(page: Page, name: string): Promise<{ id: string }> {
  const response = await page.request.post('/api/v1/admin/blog/authors', {
    headers: await adminHeaders(page),
    data: { name, bio: `${name} writes about games.` },
  });
  expect(response.status(), await response.text()).toBe(201);
  const author = dataOf(AdminBlogAuthorSchema).parse(await response.json()).data;
  remember(page, 'author', author.id);
  return author;
}

/** A blog category made through the API, removed after the test. */
export async function createTestBlogCategory(
  page: Page,
  name: string,
): Promise<{ id: string; slug: string }> {
  const response = await page.request.post('/api/v1/admin/blog/categories', {
    headers: await adminHeaders(page),
    data: { name },
  });
  expect(response.status(), await response.text()).toBe(201);
  const category = dataOf(AdminBlogCategorySchema).parse(await response.json()).data;
  remember(page, 'blogCategory', category.id);
  return category;
}

/** Remembers the footer section with this title (made in the panel), so it is removed after the test. */
export async function trackTestMenu(page: Page, title: string): Promise<void> {
  const response = await page.request.get('/api/v1/admin/navigation/menus');
  expect(response.status()).toBe(200);
  const menus = dataOf(AdminNavigationMenuSchema.array()).parse(await response.json()).data;
  for (const menu of menus.filter((item) => item.title === title)) {
    remember(page, 'menu', menu.id);
  }
}

/** Runs SQL on the test database. */
async function withDatabase(work: (client: pg.Client) => Promise<void>): Promise<void> {
  const client = new pg.Client({ connectionString: requiredEnv('DATABASE_URL') });
  await client.connect();
  try {
    await work(client);
  } finally {
    await client.end();
  }
}

/** The ids or paths of one kind the test made, forgotten as they are returned. */
function takeMade(page: Page, kind: MadeKind): string[] {
  const values = madeBy.get(page)?.get(kind);
  if (values === undefined) {
    return [];
  }
  const taken = [...values];
  values.clear();
  return taken;
}

/**
 * Removes what the test made: posts first (they use the authors, categories and images), then the rest.
 * A page's or post's revisions go with it (database triggers), and so do the redirects its slug changes made.
 */
export async function deleteTestContent({ page }: { page: Page }): Promise<void> {
  const posts = takeMade(page, 'post');
  const pages = takeMade(page, 'page');
  const authors = takeMade(page, 'author');
  const blogCategories = takeMade(page, 'blogCategory');
  const menus = takeMade(page, 'menu');
  const redirectPaths = takeMade(page, 'redirectPath');
  await withDatabase(async (client) => {
    await client.query('delete from blog_posts where id = any($1::uuid[])', [posts]);
    await client.query('delete from blog_authors where id = any($1::uuid[])', [authors]);
    await client.query('delete from blog_categories where id = any($1::uuid[])', [blogCategories]);
    await client.query('delete from content_pages where id = any($1::uuid[])', [pages]);
    await client.query('delete from navigation_menus where id = any($1::uuid[])', [menus]);
    await client.query('delete from url_redirects where from_path = any($1) or to_path = any($1)', [
      redirectPaths,
    ]);
  });
  const media = takeMade(page, 'media');
  if (media.length > 0) {
    const headers = await adminHeaders(page);
    for (const id of media) {
      const response = await page.request.delete(`/api/v1/admin/media/${id}`, { headers });
      expect([204, 404], `deleting media ${id}`).toContain(response.status());
    }
  }
}

// --- The website ---------------------------------------------------------------------------------------

/** The paths a sitemap file lists, read straight from the website (no browser cache). */
async function sitemapPaths(file: string): Promise<string[]> {
  const response = await fetch(`${WEB_TEST_ORIGIN}${file}`);
  expect(response.status, file).toBe(200);
  return [...(await response.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map(
    (match) => new URL(match[1] ?? '').pathname,
  );
}

/**
 * Every path the sitemap files of one kind list (`games` reads `games.xml`, `games-2.xml`…), as the index
 * names them.
 */
export async function pathsInSitemaps(kind: 'games' | 'blog' | 'pages'): Promise<string[]> {
  const files = (await sitemapPaths('/sitemap.xml')).filter((file) =>
    new RegExp(`^/sitemaps/${kind}(-\\d+)?\\.xml$`).test(file),
  );
  const paths: string[] = [];
  for (const file of files) {
    paths.push(...(await sitemapPaths(file)));
  }
  return paths;
}

/** The website's first answer for a path, `status location`, without following a redirect. */
export async function websiteFirstHop(path: string): Promise<string> {
  const response = await fetch(`${WEB_TEST_ORIGIN}${path}`, { redirect: 'manual' });
  const location = response.headers.get('location');
  return location === null
    ? String(response.status)
    : `${String(response.status)} ${new URL(location, WEB_TEST_ORIGIN).pathname}`;
}

/** The page's `<title>` and the path of its canonical address. */
export async function titleAndCanonicalPath(
  site: Page,
): Promise<{ title: string; canonicalPath: string | null }> {
  const canonical = await site
    .locator('link[rel="canonical"]')
    .getAttribute('href', { timeout: 2_000 })
    .catch(() => null);
  return {
    title: await site.title(),
    canonicalPath: canonical === null ? null : new URL(canonical).pathname,
  };
}

// --- The rich-text editor ------------------------------------------------------------------------------

/** Pastes HTML at the cursor through the editor's own paste handling. */
async function pasteHtml(editor: Locator, html: string): Promise<void> {
  await editor.evaluate((element, pasted) => {
    const tiptap: unknown = Reflect.get(element, 'editor');
    const view: unknown =
      typeof tiptap === 'object' && tiptap !== null ? Reflect.get(tiptap, 'view') : undefined;
    const paste: unknown =
      typeof view === 'object' && view !== null ? Reflect.get(view, 'pasteHTML') : undefined;
    if (typeof paste !== 'function') {
      throw new Error('No editor on this element.');
    }
    Reflect.apply(paste, view, [pasted]);
  }, html);
}

/**
 * Pastes pieces of HTML into the focused rich-text editor, each on a new line, as a person pasting snippets
 * from other pages would. It uses the editor's own paste handling (kyp/adminpanel/testing.md: Firefox
 * ignores data given to a made-up paste event). Each piece is read on its own, so a broken one cannot
 * swallow the next.
 */
export async function pasteIntoEditor(editor: Locator, pieces: readonly string[]): Promise<void> {
  for (const piece of pieces) {
    await pasteHtml(editor, piece);
    await editor.press('Enter');
  }
}
