/**
 * P4-BE-04: sitemap and robots data against a real database — publish, unpublish, delete and slug change
 * are reflected; `noindex` items, drafts, hidden and thin categories and tags are absent; the `static` type;
 * the 5,000-URL file size; the games query uses its index; robots rules from the settings; maintenance mode
 * closes the routes.
 */
import { randomBytes } from 'node:crypto';

import { sql } from '@zappyo/database';
import {
  AdminSeoSettingsSchema,
  dataOf,
  RobotsRulesSchema,
  SITEMAP_PAGE_SIZE,
  SitemapIndexSchema,
  SitemapPageSchema,
  SettingsGroupSchema,
  SUPER_ADMIN_ROLE_KEY,
  type SitemapType,
} from '@zappyo/validation';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { buildTestApp, type TestApp } from '#test/helpers/build-test-app.js';
import { createReadyGame } from '#test/helpers/factories/index.js';
import { loginAsAdmin, type SignedInAdmin } from '#test/helpers/login-as-admin.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';
import { gamesPageSql } from './sitemap.repository.js';

const database = useTestDatabase();
const redis = useTestRedis();
const STORAGE_ENV = inject('storageEnv');
const IndexBody = dataOf(SitemapIndexSchema);
const RobotsBody = dataOf(RobotsRulesSchema);
const SeoSettingsBody = dataOf(AdminSeoSettingsSchema);
const SettingsBody = dataOf(SettingsGroupSchema);

let testApp: TestApp;
let admin: SignedInAdmin;
let categoryId: string;

beforeAll(async () => {
  testApp = await buildTestApp({ database: database.client, redis, environment: STORAGE_ENV });
  admin = await loginAsAdmin(database.client, { roleKeys: [SUPER_ADMIN_ROLE_KEY] });
  categoryId = (
    await database.client.category.create({
      data: { slug: `sm-${unique()}`, name: 'Sitemap', gamesCount: 5n },
    })
  ).id;
});

afterAll(async () => {
  await testApp.close();
});

function unique(): string {
  return randomBytes(5).toString('hex');
}

function send(method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, payload?: object) {
  return testApp.app.inject({
    method,
    url,
    cookies: admin.cookies,
    headers: method === 'GET' ? {} : admin.writeHeaders,
    ...(payload === undefined ? {} : { payload }),
  });
}

function ok(response: Awaited<ReturnType<typeof send>>, status = 200) {
  expect(response.statusCode, response.body).toBe(status);
  return response;
}

async function sitemap(type: SitemapType, page = 1) {
  const response = await testApp.app.inject({
    method: 'GET',
    url: `/v1/seo/sitemap/${type}?page=${String(page)}`,
  });
  expect(response.statusCode, response.body).toBe(200);
  return SitemapPageSchema.parse(response.json());
}

async function pathsOf(type: SitemapType): Promise<string[]> {
  return (await sitemap(type)).data.map((entry) => entry.path);
}

async function index() {
  const response = await testApp.app.inject({ method: 'GET', url: '/v1/seo/sitemap' });
  expect(response.statusCode, response.body).toBe(200);
  return IndexBody.parse(response.json()).data.sitemaps;
}

async function publishedGame(title = 'Listed Game') {
  const game = await createReadyGame(database.client, {
    adminUserId: admin.adminUserId,
    categoryId,
    title,
  });
  ok(await send('POST', `/v1/admin/games/${game.id}/publish`));
  return database.client.game.findUniqueOrThrow({ where: { id: game.id } });
}

describe('GET /v1/seo/sitemap/games', () => {
  it('lists a game once published, and not after unpublish', async () => {
    const draft = await createReadyGame(database.client, {
      adminUserId: admin.adminUserId,
      categoryId,
      title: 'Not Yet',
    });
    expect(await pathsOf('games')).not.toContain(`/games/${draft.slug}`);

    const game = await publishedGame();
    const entry = (await sitemap('games')).data.find((item) => item.path === `/games/${game.slug}`);
    expect(entry?.lastModified).toBe(game.updatedAt.toISOString());

    ok(await send('POST', `/v1/admin/games/${game.id}/unpublish`));
    expect(await pathsOf('games')).not.toContain(`/games/${game.slug}`);
  });

  it('drops a deleted game and follows a slug change', async () => {
    const deleted = await publishedGame();
    ok(await send('DELETE', `/v1/admin/games/${deleted.id}`), 204);
    expect(await pathsOf('games')).not.toContain(`/games/${deleted.slug}`);

    const renamed = await publishedGame();
    const newSlug = `renamed-${unique()}`;
    ok(
      await send('PATCH', `/v1/admin/games/${renamed.id}`, {
        updatedAt: renamed.updatedAt.toISOString(),
        slug: newSlug,
      }),
    );
    const paths = await pathsOf('games');
    expect(paths).toContain(`/games/${newSlug}`);
    expect(paths).not.toContain(`/games/${renamed.slug}`);
  });

  it('leaves out a noindex game', async () => {
    const game = await publishedGame();
    await database.client.game.update({ where: { id: game.id }, data: { isIndexable: false } });
    expect(await pathsOf('games')).not.toContain(`/games/${game.slug}`);
  });

  it('gives the thumbnail for the image entry when it is processed', async () => {
    const game = await publishedGame();
    const thumbnail = await database.client.gameMedia.findFirstOrThrow({
      where: { gameId: game.id, role: 'THUMBNAIL' },
    });
    const key = `media/2026/12/${unique()}/w640.webp`;
    await database.client.mediaAsset.update({
      where: { id: thumbnail.mediaAssetId },
      data: { variants: [{ format: 'webp', width: 640, height: 360, sizeBytes: 10, key }] },
    });
    const entry = (await sitemap('games')).data.find((item) => item.path === `/games/${game.slug}`);
    expect(entry?.imageUrl).toContain(key);
  });
});

describe('the other types', () => {
  it('lists visible, indexable categories and tags with enough games', async () => {
    const make = (data: object) =>
      database.client.category.create({ data: { slug: `c-${unique()}`, name: 'C', ...data } });
    const listed = await make({ gamesCount: 1n });
    const empty = await make({ gamesCount: 0n });
    const hidden = await make({ gamesCount: 3n, isVisible: false });
    const noindex = await make({ gamesCount: 3n, isIndexable: false });
    const categories = await pathsOf('categories');
    expect(categories).toContain(`/category/${listed.slug}`);
    for (const absent of [empty, hidden, noindex]) {
      expect(categories).not.toContain(`/category/${absent.slug}`);
    }

    const tag = await database.client.tag.create({
      data: { slug: `t-${unique()}`, name: 'T', gamesCount: 2n },
    });
    const thinTag = await database.client.tag.create({
      data: { slug: `t-${unique()}`, name: 'Thin', gamesCount: 0n },
    });
    const tags = await pathsOf('tags');
    expect(tags).toContain(`/tag/${tag.slug}`);
    expect(tags).not.toContain(`/tag/${thinTag.slug}`);
  });

  it('follows the minimum games to index from the SEO settings', async () => {
    const tag = await database.client.tag.create({
      data: { slug: `t-${unique()}`, name: 'Few', gamesCount: 2n },
    });
    const current = SeoSettingsBody.parse(
      ok(await send('GET', '/v1/admin/seo/settings')).json(),
    ).data;
    ok(
      await send('PUT', '/v1/admin/seo/settings', {
        updatedAt: current.updatedAt,
        values: { ...current.values, tagMinGamesToIndex: 3 },
      }),
    );
    expect(await pathsOf('tags')).not.toContain(`/tag/${tag.slug}`);
    const saved = SeoSettingsBody.parse(
      ok(await send('GET', '/v1/admin/seo/settings')).json(),
    ).data;
    ok(
      await send('PUT', '/v1/admin/seo/settings', {
        updatedAt: saved.updatedAt,
        values: { ...saved.values, tagMinGamesToIndex: current.values.tagMinGamesToIndex },
      }),
    );
    expect(await pathsOf('tags')).toContain(`/tag/${tag.slug}`);
  });

  it('lists published, indexable collections, pages and posts only', async () => {
    const published = { status: 'PUBLISHED' as const, publishedAt: new Date() };
    const collection = await database.client.collection.create({
      data: { slug: `col-${unique()}`, title: 'Col', ...published },
    });
    const draftCollection = await database.client.collection.create({
      data: { slug: `col-${unique()}`, title: 'Draft' },
    });
    expect(await pathsOf('collections')).toContain(`/collection/${collection.slug}`);
    expect(await pathsOf('collections')).not.toContain(`/collection/${draftCollection.slug}`);

    const page = await database.client.contentPage.create({
      data: { slug: `page-${unique()}`, title: 'Page', ...published },
    });
    const noindexPage = await database.client.contentPage.create({
      data: { slug: `page-${unique()}`, title: 'Hidden', isIndexable: false, ...published },
    });
    const deletedPage = await database.client.contentPage.create({
      data: { slug: `page-${unique()}`, title: 'Gone', deletedAt: new Date(), ...published },
    });
    const pages = await pathsOf('pages');
    expect(pages).toContain(`/${page.slug}`);
    expect(pages).not.toContain(`/${noindexPage.slug}`);
    expect(pages).not.toContain(`/${deletedPage.slug}`);

    const post = await database.client.blogPost.create({
      data: { slug: `post-${unique()}`, title: 'Post', ...published },
    });
    const draftPost = await database.client.blogPost.create({
      data: { slug: `post-${unique()}`, title: 'Draft post' },
    });
    expect(await pathsOf('blog')).toContain(`/blog/${post.slug}`);
    expect(await pathsOf('blog')).not.toContain(`/blog/${draftPost.slug}`);
  });

  it('static: the fixed pages and the blog categories with a published post', async () => {
    const withPost = await database.client.blogCategory.create({
      data: { slug: `bc-${unique()}`, name: 'News' },
    });
    const empty = await database.client.blogCategory.create({
      data: { slug: `bc-${unique()}`, name: 'Empty' },
    });
    await database.client.blogPost.create({
      data: {
        slug: `post-${unique()}`,
        title: 'In news',
        status: 'PUBLISHED',
        publishedAt: new Date(),
        blogCategoryId: withPost.id,
      },
    });
    const entries = (await sitemap('static')).data;
    expect(entries.slice(0, 7).map((entry) => entry.path)).toEqual([
      '/',
      '/games',
      '/new-games',
      '/popular-games',
      '/trending-games',
      '/faq',
      '/blog',
    ]);
    const paths = entries.map((entry) => entry.path);
    expect(paths).toEqual(expect.arrayContaining(['/contact-us', '/submit-game']));
    expect(paths).toContain(`/blog/category/${withPost.slug}`);
    expect(paths).not.toContain(`/blog/category/${empty.slug}`);
  });
});

describe('GET /v1/seo/sitemap (the index)', () => {
  it('lists every type in order with counts that match the files', async () => {
    const sitemaps = await index();
    expect(sitemaps.map((file) => file.type)).toEqual([
      'static',
      'games',
      'categories',
      'tags',
      'collections',
      'pages',
      'blog',
    ]);
    for (const file of sitemaps) {
      const page = await sitemap(file.type);
      expect(page.meta.total, file.type).toBe(file.count);
      expect(file.pages).toBe(Math.ceil(file.count / SITEMAP_PAGE_SIZE));
    }
    expect(sitemaps.find((file) => file.type === 'games')?.lastModified).not.toBeNull();
  });

  it('gives the same index to the admin panel with seo.manage only, uncached (P4-AD-05)', async () => {
    const admins = IndexBody.parse(ok(await send('GET', '/v1/admin/seo/sitemap')).json()).data;
    expect(admins.sitemaps).toEqual(await index());
    const editor = await loginAsAdmin(database.client, { permissions: ['games.edit'] });
    const refused = await testApp.app.inject({
      method: 'GET',
      url: '/v1/admin/seo/sitemap',
      cookies: editor.cookies,
    });
    expect(refused.statusCode).toBe(403);
    const seoManager = await loginAsAdmin(database.client, { permissions: ['seo.manage'] });
    const allowed = await testApp.app.inject({
      method: 'GET',
      url: '/v1/admin/seo/sitemap',
      cookies: seoManager.cookies,
    });
    expect(allowed.statusCode).toBe(200);
    expect(allowed.headers['cache-control']).not.toBe('public, max-age=300');
  });

  it('refuses an unknown type and a page past the last file', async () => {
    const unknown = await testApp.app.inject({ method: 'GET', url: '/v1/seo/sitemap/users' });
    expect(unknown.statusCode).toBe(400);
    const past = await testApp.app.inject({ method: 'GET', url: '/v1/seo/sitemap/pages?page=9' });
    expect(past.statusCode).toBe(404);
  });
});

describe('GET /v1/seo/robots', () => {
  it('always disallows the private paths and adds the admin’s own', async () => {
    const read = async () =>
      RobotsBody.parse((await testApp.app.inject({ method: 'GET', url: '/v1/seo/robots' })).json())
        .data;
    const before = await read();
    expect(before.sitemapPath).toBe('/sitemap.xml');
    expect(before.disallow).toEqual(expect.arrayContaining(['/account', '/admin/', '/api/']));
    expect(before.disallow).not.toContain('/search');

    const current = SeoSettingsBody.parse(
      ok(await send('GET', '/v1/admin/seo/settings')).json(),
    ).data;
    ok(
      await send('PUT', '/v1/admin/seo/settings', {
        updatedAt: current.updatedAt,
        values: { ...current.values, robotsDisallowedPaths: ['/old-section/', '/account'] },
      }),
    );
    const after = await read();
    expect(after.disallow).toContain('/old-section/');
    expect(after.disallow.filter((path) => path === '/account')).toHaveLength(1);
  });
});

describe('size and speed', () => {
  it('splits files at 5,000 URLs, and the games query uses the (status, published_at) index', async () => {
    const run = unique();
    // A few thousand drafts and just over one file of public external games.
    await database.client.$executeRaw(sql`
      INSERT INTO games (id, game_key, slug, title, integration_method, status, updated_at)
      SELECT gen_random_uuid(), 'd' || ${run} || n, 'draft-' || ${run} || '-' || n,
        'Draft', 'ZIP_UPLOAD', 'DRAFT', now()
      FROM generate_series(1, 6000) AS n`);
    await database.client.$executeRaw(sql`
      INSERT INTO games (id, game_key, slug, title, integration_method, external_url, status,
        published_at, updated_at)
      SELECT gen_random_uuid(), 'b' || ${run} || n, 'bulk-' || ${run} || '-' || n,
        'Bulk', 'EXTERNAL_URL', 'https://games.example/' || n, 'PUBLISHED',
        now() - n * interval '1 minute', now()
      FROM generate_series(1, ${SITEMAP_PAGE_SIZE + 10}) AS n`);
    await database.client.$executeRaw(sql`ANALYZE games`);

    const games = (await index()).find((file) => file.type === 'games');
    expect(games?.count).toBeGreaterThan(SITEMAP_PAGE_SIZE);
    expect(games?.pages).toBe(2);
    const first = await sitemap('games', 1);
    expect(first.data).toHaveLength(SITEMAP_PAGE_SIZE);
    const second = await sitemap('games', 2);
    expect(second.data.length).toBe((games?.count ?? 0) - SITEMAP_PAGE_SIZE);
    expect(new Set([...first.data, ...second.data].map((entry) => entry.path)).size).toBe(
      games?.count,
    );

    const plan = await database.client.$queryRaw<Array<{ 'QUERY PLAN': string }>>(
      sql`EXPLAIN ${gamesPageSql({ skip: 0, take: SITEMAP_PAGE_SIZE })}`,
    );
    const text = plan.map((row) => row['QUERY PLAN']).join('\n');
    expect(text).toContain('games_status_published_at_idx');
    expect(text).not.toMatch(/Seq Scan on games/);
  });
});

describe('maintenance mode', () => {
  it('closes the sitemap and robots routes, not the admin’s sitemap status', async () => {
    const current = SettingsBody.parse(
      ok(await send('GET', '/v1/admin/settings/maintenance')).json(),
    ).data;
    ok(
      await send('PUT', '/v1/admin/settings/maintenance', {
        updatedAt: current.updatedAt,
        values: { ...current.values, isEnabled: true },
      }),
    );
    for (const url of ['/v1/seo/sitemap', '/v1/seo/sitemap/games', '/v1/seo/robots']) {
      const response = await testApp.app.inject({ method: 'GET', url });
      expect(response.statusCode, url).toBe(503);
    }
    // The admin panel's sitemap status keeps working.
    ok(await send('GET', '/v1/admin/seo/sitemap'));
    const saved = SettingsBody.parse(
      ok(await send('GET', '/v1/admin/settings/maintenance')).json(),
    ).data;
    ok(
      await send('PUT', '/v1/admin/settings/maintenance', {
        updatedAt: saved.updatedAt,
        values: { ...saved.values, isEnabled: false },
      }),
    );
  });
});
