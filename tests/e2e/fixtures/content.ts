/**
 * P4-FE-14: what the cache-refresh tests change through the admin API besides games and categories: CMS
 * pages, blog posts, FAQ groups and menus (removed again after each test), the settings groups (put back by
 * the test), and a cached website page whose data then changes straight in the database, where no refresh
 * is sent, to see that a change elsewhere did not make the website read it again.
 */
import { randomUUID } from 'node:crypto';

import { expect, type Page } from '@playwright/test';
import { requiredEnv } from '@admin-tests/test-env';
import {
  AdminBlogPostSchema,
  AdminFaqGroupSchema,
  AdminNavigationMenuSchema,
  AdminPageSchema,
  AdminSeoSettingsSchema,
  AdminTagSchema,
  dataOf,
  SettingsGroupSchema,
  type AdminSeoSettingsValues,
} from '@zappyo/validation';
import pg from 'pg';

import { adminHeaders, expectOnWebsite, WEBSITE_CATCH_UP_MS } from './public-site';
import { WEB_TEST_ORIGIN } from './website';

type Method = 'POST' | 'PATCH' | 'PUT' | 'DELETE';

/** One change through the admin API as the signed-in admin; fails the test unless it is accepted. */
async function adminChange(page: Page, method: Method, path: string, data?: object) {
  const response = await page.request.fetch(`/api/v1/admin${path}`, {
    method,
    headers: await adminHeaders(page),
    ...(data === undefined ? {} : { data }),
  });
  expect(response.status(), `${method} ${path}: ${await response.text()}`).toBeLessThan(300);
  return response;
}

async function adminRead(page: Page, path: string): Promise<unknown> {
  const response = await page.request.get(`/api/v1/admin${path}`);
  expect(response.status(), `GET ${path}`).toBe(200);
  return response.json();
}

// --- Content made by a test, deleted when it ends ----------------------------------------------------------

/** The admin API paths of what each page's test made, deleted in reverse order after it. */
const madeBy = new WeakMap<Page, string[]>();

function track(page: Page, path: string): void {
  madeBy.set(page, [...(madeBy.get(page) ?? []), path]);
}

/**
 * Deletes the pages, posts, FAQ groups, menus and tags the test made. One already gone counts as deleted.
 * Every deletion is tried before a failed one is reported, so one refusal leaves nothing else behind.
 */
export async function deleteTestContent({ page }: { page: Page }): Promise<void> {
  const paths = madeBy.get(page) ?? [];
  madeBy.delete(page);
  const answers: string[] = [];
  for (const path of paths.toReversed()) {
    const response = await page.request.delete(`/api/v1/admin${path}`, {
      headers: await adminHeaders(page),
    });
    answers.push(`${path}: ${String(response.status())}`);
  }
  for (const answer of answers) {
    expect(answer).toMatch(/: (204|404)$/);
  }
}

/** A published item of the admin API, with what a later change needs. */
export interface PublishedItem {
  id: string;
  slug: string;
  updatedAt: string;
}

const TagBody = dataOf(AdminTagSchema);

/** Saves a new name for a tag through the API, as its form does; the slug stays. */
export async function renameTestTag(page: Page, tagId: string, name: string): Promise<void> {
  const { updatedAt } = TagBody.parse(await adminRead(page, `/tags/${tagId}`)).data;
  await adminChange(page, 'PATCH', `/tags/${tagId}`, { name, updatedAt });
}

const PageBody = dataOf(AdminPageSchema);
const PostBody = dataOf(AdminBlogPostSchema);

/**
 * The website's child sitemap `name` (`pages`, `blog`), as a crawler reads it; empty while the file is not
 * there, as for a type with no published address yet.
 */
async function sitemapText(name: string): Promise<string> {
  const response = await fetch(`${WEB_TEST_ORIGIN}/sitemaps/${name}.xml`);
  expect([200, 404], `/sitemaps/${name}.xml`).toContain(response.status);
  return response.status === 200 ? response.text() : '';
}

/**
 * Publishes through the API, then waits until the website's cached sitemap lists the new address: the
 * refresh the publication sends has then landed, so no part of it reaches a page the test reads later.
 * The sitemap is read once before, so it is cached and changes only through that refresh.
 */
async function publishAndAwaitRefresh(
  sitemap: string,
  publish: () => Promise<PublishedItem>,
  pathOf: (slug: string) => string,
): Promise<PublishedItem> {
  await sitemapText(sitemap);
  const published = await publish();
  await expect
    .poll(() => sitemapText(sitemap), { timeout: WEBSITE_CATCH_UP_MS })
    .toContain(`${pathOf(published.slug)}</loc>`);
  return published;
}

/**
 * A CMS page made and published through the API (deleted after the test), once the refresh of its
 * publication has reached the website.
 */
export async function publishTestPage(page: Page, title: string): Promise<PublishedItem> {
  return publishAndAwaitRefresh(
    'pages',
    () => publishPage(page, title),
    (slug) => `/${slug}`,
  );
}

async function publishPage(page: Page, title: string): Promise<PublishedItem> {
  const created = PageBody.parse(
    await (
      await adminChange(page, 'POST', '/pages', { title, contentHtml: '<p>Made by a test.</p>' })
    ).json(),
  ).data;
  track(page, `/pages/${created.id}`);
  const published = PageBody.parse(
    await (
      await adminChange(page, 'POST', `/pages/${created.id}/publish`, {
        updatedAt: created.updatedAt,
      })
    ).json(),
  ).data;
  return { id: published.id, slug: published.slug, updatedAt: published.updatedAt };
}

/** Saves a new title for a CMS page through the API, as its editor does. */
export async function retitleTestPage(
  page: Page,
  item: PublishedItem,
  title: string,
): Promise<void> {
  await adminChange(page, 'PATCH', `/pages/${item.id}`, { title, updatedAt: item.updatedAt });
}

/**
 * A blog post made and published through the API (deleted after the test), once the refresh of its
 * publication has reached the website.
 */
export async function publishTestPost(page: Page, title: string): Promise<PublishedItem> {
  return publishAndAwaitRefresh(
    'blog',
    () => publishPost(page, title),
    (slug) => `/blog/${slug}`,
  );
}

async function publishPost(page: Page, title: string): Promise<PublishedItem> {
  const created = PostBody.parse(
    await (
      await adminChange(page, 'POST', '/blog/posts', {
        title,
        excerpt: 'Made by a test.',
        contentHtml: '<p>Made by a test.</p>',
      })
    ).json(),
  ).data;
  track(page, `/blog/posts/${created.id}`);
  const published = PostBody.parse(
    await (
      await adminChange(page, 'POST', `/blog/posts/${created.id}/publish`, {
        updatedAt: created.updatedAt,
      })
    ).json(),
  ).data;
  return { id: published.id, slug: published.slug, updatedAt: published.updatedAt };
}

/** Saves a new title for a blog post through the API, as its editor does. */
export async function retitleTestPost(
  page: Page,
  item: PublishedItem,
  title: string,
): Promise<void> {
  await adminChange(page, 'PATCH', `/blog/posts/${item.id}`, { title, updatedAt: item.updatedAt });
}

const FaqGroupBody = dataOf(AdminFaqGroupSchema);

/** A question of a test FAQ group, with what a later change needs. */
export interface TestFaq {
  id: string;
  updatedAt: string;
}

/**
 * A visible FAQ group made through the API with one visible question; deleted after the test. `owner` is
 * the site FAQ page (`GLOBAL`), a game's page or a category's page.
 */
export async function createTestFaqGroup(
  page: Page,
  owner:
    | { scope: 'GLOBAL' }
    | { scope: 'GAME'; gameId: string }
    | { scope: 'CATEGORY'; categoryId: string },
  { title, question }: { title: string; question: string },
): Promise<TestFaq> {
  const group = FaqGroupBody.parse(
    await (await adminChange(page, 'POST', '/faq-groups', { ...owner, title })).json(),
  ).data;
  track(page, `/faq-groups/${group.id}`);
  const withQuestion = FaqGroupBody.parse(
    await (
      await adminChange(page, 'POST', `/faq-groups/${group.id}/faqs`, {
        question,
        answerHtml: '<p>Made by a test.</p>',
      })
    ).json(),
  ).data;
  const [faq] = withQuestion.faqs;
  if (faq === undefined) {
    throw new Error('The group has the question just added.');
  }
  return { id: faq.id, updatedAt: faq.updatedAt };
}

/** Saves a new wording for a question through the API, as the FAQ screen does. */
export async function rewordTestFaq(page: Page, faq: TestFaq, question: string): Promise<void> {
  await adminChange(page, 'PATCH', `/faqs/${faq.id}`, { question, updatedAt: faq.updatedAt });
}

const MenuBody = dataOf(AdminNavigationMenuSchema);

/**
 * A visible footer menu made through the API with one link to a site path; deleted after the test (or by
 * `deleteTestMenu`). Returns its admin API path.
 */
export async function createTestFooterMenu(
  page: Page,
  { key, title, link }: { key: string; title: string; link: { label: string; path: string } },
): Promise<string> {
  const menu = MenuBody.parse(
    await (
      await adminChange(page, 'POST', '/navigation/menus', { key, location: 'FOOTER', title })
    ).json(),
  ).data;
  const path = `/navigation/menus/${menu.id}`;
  track(page, path);
  await adminChange(page, 'PUT', `${path}/items`, {
    items: [{ label: link.label, linkType: 'INTERNAL_PATH', target: link.path }],
    updatedAt: menu.updatedAt,
  });
  return path;
}

/** Deletes a menu the test made, through the API, as the Navigation screen does. */
export async function deleteTestMenu(page: Page, path: string): Promise<void> {
  await adminChange(page, 'DELETE', path);
}

// --- Settings, saved through the API and put back by the test ------------------------------------------

const SettingsGroupBody = dataOf(SettingsGroupSchema);
const SeoSettingsBody = dataOf(AdminSeoSettingsSchema);

/** The stored values of a settings group (`general`, `player`, …). */
export async function readSettingsGroup(
  page: Page,
  group: string,
): Promise<Record<string, unknown>> {
  return SettingsGroupBody.parse(await adminRead(page, `/settings/${group}`)).data.values;
}

/** Saves a settings group's values through the API, as its settings screen does. */
export async function saveSettingsGroup(
  page: Page,
  group: string,
  values: Record<string, unknown>,
): Promise<void> {
  const { updatedAt } = SettingsGroupBody.parse(await adminRead(page, `/settings/${group}`)).data;
  await adminChange(page, 'PUT', `/settings/${group}`, { values, updatedAt });
}

/** The SEO settings' values, as the SEO settings screen loads them. */
export async function readSeoSettings(page: Page): Promise<AdminSeoSettingsValues> {
  return SeoSettingsBody.parse(await adminRead(page, '/seo/settings')).data.values;
}

/** Saves the SEO settings through the API, as the SEO settings screen does. */
export async function saveSeoSettings(page: Page, values: AdminSeoSettingsValues): Promise<void> {
  const { updatedAt } = SeoSettingsBody.parse(await adminRead(page, '/seo/settings')).data;
  await adminChange(page, 'PUT', '/seo/settings', { values, updatedAt });
}

// --- Straight in the database, where no refresh is sent ----------------------------------------------

/** Runs one statement that changes exactly one row; answers the row it returns, if any. */
async function inDatabase(
  statement: string,
  values: readonly unknown[],
): Promise<Record<string, unknown>> {
  const client = new pg.Client({ connectionString: requiredEnv('DATABASE_URL') });
  await client.connect();
  try {
    const result = await client.query<Record<string, unknown>>(statement, [...values]);
    expect(result.rowCount).toBe(1);
    return result.rows[0] ?? {};
  } finally {
    await client.end();
  }
}

/** Sets a game's like count straight in PostgreSQL: a vote never refreshes the website either (BE-0022). */
export async function storeLikes(gameId: string, likes: number): Promise<void> {
  await inDatabase('update games set likes_count = $2, dislikes_count = 0 where id = $1', [
    gameId,
    likes,
  ]);
}

/**
 * A page the website has read and cached, whose data then changes where nothing tells the website: a tag
 * written straight in PostgreSQL (so no refresh of its own is on its way), read once on the website, then
 * renamed in PostgreSQL. The API keeps no copy of a tag page, so the website shows the new name as soon as
 * it reads the tag again. `expectNotReadAgain` checks that it still shows the old name: whatever was changed
 * meanwhile did not refresh this page's data. The tag is deleted through the API after the test.
 */
export async function untouchedTagPage(
  page: Page,
  site: Page,
  name: string,
): Promise<{ expectNotReadAgain: () => Promise<void> }> {
  const slug = `untouched-${randomUUID().slice(0, 8)}`;
  const row = await inDatabase(
    'insert into tags (id, slug, name, updated_at) values (uuidv7(), $1, $2, now()) returning id',
    [slug, name],
  );
  const id = String(row['id']);
  track(page, `/tags/${id}`);
  const path = `/tag/${slug}`;
  const cachedHeading = site.getByRole('heading', { level: 1, name: `${name} Games` });
  await expectOnWebsite(site, path, async () => {
    await expect(cachedHeading).toBeVisible();
  });
  await inDatabase('update tags set name = $2 where id = $1', [id, `${name} Unseen`]);
  return {
    async expectNotReadAgain() {
      await site.goto(`${WEB_TEST_ORIGIN}${path}`);
      await expect(cachedHeading).toBeVisible();
    },
  };
}
