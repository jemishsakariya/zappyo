/**
 * P3-BE-07: admin changes refresh the website's cache through one `revalidate-web-cache` job, after the
 * commit, with the tags of kyp/backend/caching.md section 6. Real database and Redis; the jobs are captured
 * by the test app (`cacheRefreshes`). Every test makes its own games and catalogue entries.
 */
import { randomBytes } from 'node:crypto';

import {
  AdminCollectionSchema,
  dataOf,
  SettingsGroupSchema,
  SUPER_ADMIN_ROLE_KEY,
  type JobSpec,
} from '@zappyo/validation';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import type { z } from 'zod';

import type { JobProducer } from '../queues/job-producer.js';
import { createManualClock } from '../time/clock.js';
import { buildTestApp, TEST_INTERNAL_SECRET, type TestApp } from '#test/helpers/build-test-app.js';
import { createReadyGame } from '#test/helpers/factories/index.js';
import { loginAsAdmin, type SignedInAdmin } from '#test/helpers/login-as-admin.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';

const database = useTestDatabase();
const redis = useTestRedis();
const STORAGE_ENV = inject('storageEnv');
const SettingsGroupBody = dataOf(SettingsGroupSchema);
const CollectionBody = dataOf(AdminCollectionSchema);

const clock = createManualClock(new Date());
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

afterAll(async () => {
  await testApp.close();
});

beforeEach(() => {
  testApp.cacheRefreshes.length = 0;
});

function unique(): string {
  return randomBytes(5).toString('hex');
}

function send(
  method: 'POST' | 'PATCH' | 'PUT' | 'DELETE',
  url: string,
  payload?: object,
  app = testApp,
) {
  return app.app.inject({
    method,
    url,
    cookies: admin.cookies,
    headers: admin.writeHeaders,
    ...(payload === undefined ? {} : { payload }),
  });
}

async function sent(
  method: 'POST' | 'PATCH' | 'PUT' | 'DELETE',
  url: string,
  payload?: object,
): Promise<unknown> {
  const response = await send(method, url, payload);
  expect(response.statusCode, response.body).toBeLessThan(300);
  return response.statusCode === 204 ? null : response.json();
}

async function updatedAtOf(gameId: string): Promise<string> {
  const row = await database.client.game.findUniqueOrThrow({ where: { id: gameId } });
  return row.updatedAt.toISOString();
}

/** A ready draft in a category and a tag of its own. */
async function readyGame() {
  const category = await database.client.category.create({
    data: { slug: `category-${unique()}`, name: 'Racing' },
  });
  const tag = await database.client.tag.create({ data: { slug: `tag-${unique()}`, name: 'Cars' } });
  const game = await createReadyGame(database.client, {
    adminUserId: admin.adminUserId,
    categoryId: category.id,
    tagIds: [tag.id],
  });
  return { game, category, tag };
}

async function publishedGame() {
  const created = await readyGame();
  await sent('POST', `/v1/admin/games/${created.game.id}/publish`);
  testApp.cacheRefreshes.length = 0;
  return created;
}

describe('game changes', () => {
  it('publishing a game queues one job with its page, the lists and its category and tag', async () => {
    const { game, category, tag } = await readyGame();
    await sent('POST', `/v1/admin/games/${game.id}/publish`);
    expect(testApp.cacheRefreshes).toEqual([
      [
        `game:${game.slug}`,
        'games',
        'home',
        'categories',
        'tags',
        `category:${category.slug}`,
        `tag:${tag.slug}`,
      ],
    ]);
  });

  it('hiding, disabling and binning a published game each refresh its lists', async () => {
    for (const change of [
      (id: string) => sent('POST', `/v1/admin/games/${id}/unpublish`),
      (id: string) => sent('POST', `/v1/admin/games/${id}/disable`, { reason: 'Broken.' }),
      (id: string) => sent('DELETE', `/v1/admin/games/${id}`),
    ]) {
      const { game } = await publishedGame();
      await change(game.id);
      expect(testApp.cacheRefreshes).toHaveLength(1);
      expect(testApp.cacheRefreshes[0]).toEqual(
        expect.arrayContaining([`game:${game.slug}`, 'games', 'home']),
      );
      testApp.cacheRefreshes.length = 0;
    }
  });

  it('a refused change rolls back and refreshes nothing', async () => {
    const { game } = await readyGame();
    await database.client.game.update({
      where: { id: game.id },
      data: { isLicenseConfirmed: false },
    });
    const response = await send('POST', `/v1/admin/games/${game.id}/publish`);
    expect(response.statusCode).toBe(422);
    const stale = await send('PATCH', `/v1/admin/games/${game.id}`, {
      title: 'Too late',
      updatedAt: '2020-01-01T00:00:00.000Z',
    });
    expect(stale.statusCode).toBe(409);
    expect(testApp.cacheRefreshes).toEqual([]);
  });

  it('editing a draft refreshes nothing: no page shows it', async () => {
    const { game } = await readyGame();
    await sent('PATCH', `/v1/admin/games/${game.id}`, {
      title: 'Still a draft',
      updatedAt: await updatedAtOf(game.id),
    });
    expect(testApp.cacheRefreshes).toEqual([]);
  });

  it('a page-only edit refreshes the game page alone; a new slug refreshes both pages and SEO', async () => {
    const { game } = await publishedGame();
    await sent('PATCH', `/v1/admin/games/${game.id}`, {
      longDescriptionHtml: '<p>A longer story.</p>',
      updatedAt: await updatedAtOf(game.id),
    });
    expect(testApp.cacheRefreshes).toEqual([[`game:${game.slug}`]]);

    testApp.cacheRefreshes.length = 0;
    const newSlug = `renamed-${unique()}`;
    await sent('PATCH', `/v1/admin/games/${game.id}`, {
      slug: newSlug,
      updatedAt: await updatedAtOf(game.id),
    });
    expect(testApp.cacheRefreshes).toHaveLength(1);
    expect(testApp.cacheRefreshes[0]).toEqual(
      expect.arrayContaining([`game:${game.slug}`, `game:${newSlug}`, 'games', 'home', 'seo']),
    );
  });

  it('a bulk action queues one combined job for the games that changed', async () => {
    const first = await publishedGame();
    const second = await publishedGame();
    const draft = await readyGame();
    const response = await send('POST', '/v1/admin/games/bulk', {
      action: 'UNPUBLISH',
      gameIds: [first.game.id, draft.game.id, second.game.id],
    });
    expect(response.statusCode, response.body).toBe(200);
    expect(testApp.cacheRefreshes).toHaveLength(1);
    const [tags = []] = testApp.cacheRefreshes;
    expect(tags).toEqual(
      expect.arrayContaining([
        `game:${first.game.slug}`,
        `game:${second.game.slug}`,
        `category:${first.category.slug}`,
        `category:${second.category.slug}`,
      ]),
    );
    expect(tags).not.toContain(`game:${draft.game.slug}`);
    expect(new Set(tags).size).toBe(tags.length);
  });

  it('the scheduled run queues one job for every game it publishes', async () => {
    const first = await readyGame();
    const second = await readyGame();
    const publishAt = new Date(clock.now().getTime() + 60_000).toISOString();
    for (const { game } of [first, second]) {
      await sent('POST', `/v1/admin/games/${game.id}/schedule`, { publishAt });
    }
    expect(testApp.cacheRefreshes).toEqual([]);
    clock.advance(120_000);
    const response = await testApp.app.inject({
      method: 'POST',
      url: '/internal/publish-scheduled',
      headers: { 'x-internal-secret': TEST_INTERNAL_SECRET },
    });
    expect(response.statusCode, response.body).toBe(200);
    expect(testApp.cacheRefreshes).toHaveLength(1);
    expect(testApp.cacheRefreshes[0]).toEqual(
      expect.arrayContaining([`game:${first.game.slug}`, `game:${second.game.slug}`]),
    );
  });

  it('the manual order refreshes every game list and the homepage', async () => {
    const { game } = await publishedGame();
    await sent('PUT', '/v1/admin/games/order', { orderedGameIds: [game.id] });
    expect(testApp.cacheRefreshes).toEqual([['games', 'home']]);
  });
});

describe('catalogue, collection, homepage and settings changes', () => {
  it('renaming a category refreshes its page, the menus and the pages of its public games', async () => {
    const { game, category } = await publishedGame();
    const row = await database.client.category.findUniqueOrThrow({ where: { id: category.id } });
    await sent('PATCH', `/v1/admin/categories/${category.id}`, {
      name: 'Fast cars',
      updatedAt: row.updatedAt.toISOString(),
    });
    expect(testApp.cacheRefreshes).toEqual([
      [
        'categories',
        'navigation',
        'home',
        'games',
        `category:${category.slug}`,
        `game:${game.slug}`,
      ],
    ]);
  });

  it('renaming or hiding a category refreshes the pages of the categories under it; a text edit does not', async () => {
    const parent = await database.client.category.create({
      data: { slug: `category-${unique()}`, name: 'Sports' },
    });
    const child = await database.client.category.create({
      data: { slug: `category-${unique()}`, name: 'Football', parentId: parent.id },
    });
    const grandchild = await database.client.category.create({
      data: { slug: `category-${unique()}`, name: 'Penalties', parentId: child.id },
    });
    const updatedAt = async () =>
      (
        await database.client.category.findUniqueOrThrow({ where: { id: parent.id } })
      ).updatedAt.toISOString();

    // Their breadcrumbs show the parent's name.
    await sent('PATCH', `/v1/admin/categories/${parent.id}`, {
      name: 'Team sports',
      updatedAt: await updatedAt(),
    });
    expect(testApp.cacheRefreshes).toEqual([
      [
        'categories',
        'navigation',
        'home',
        'games',
        `category:${parent.slug}`,
        `category:${child.slug}`,
        `category:${grandchild.slug}`,
      ],
    ]);

    // Under a hidden parent their pages answer 404.
    testApp.cacheRefreshes.length = 0;
    await sent('PATCH', `/v1/admin/categories/${parent.id}`, {
      isVisible: false,
      updatedAt: await updatedAt(),
    });
    expect(testApp.cacheRefreshes[0]).toContain(`category:${grandchild.slug}`);

    // The description shows on the parent's own page only.
    testApp.cacheRefreshes.length = 0;
    await sent('PATCH', `/v1/admin/categories/${parent.id}`, {
      descriptionHtml: '<p>Ball games.</p>',
      updatedAt: await updatedAt(),
    });
    expect(testApp.cacheRefreshes).toEqual([
      ['categories', 'navigation', 'home', 'games', `category:${parent.slug}`],
    ]);
  });

  it('deleting a tag refreshes the tag list, its page and the pages of its public games', async () => {
    const { game, tag } = await publishedGame();
    await sent('DELETE', `/v1/admin/tags/${tag.id}`);
    expect(testApp.cacheRefreshes).toEqual([['tags', `tag:${tag.slug}`, `game:${game.slug}`]]);
  });

  it('a draft collection refreshes nothing; publishing it refreshes the collection pages', async () => {
    const slug = `collection-${unique()}`;
    const created = await sent('POST', '/v1/admin/collections', { title: 'Best of', slug });
    expect(testApp.cacheRefreshes).toEqual([]);
    const { id, updatedAt } = CollectionBody.parse(created).data;
    await sent('PATCH', `/v1/admin/collections/${id}`, { status: 'PUBLISHED', updatedAt });
    expect(testApp.cacheRefreshes).toEqual([
      ['collections', `collection:${slug}`, 'home', 'navigation'],
    ]);
  });

  it('a homepage change refreshes the homepage', async () => {
    await sent('POST', '/v1/admin/homepage/sections', { title: `New ${unique()}`, type: 'NEW' });
    expect(testApp.cacheRefreshes).toEqual([['home']]);
  });

  it('saving the general settings refreshes the website settings and every page’s SEO values', async () => {
    const response = await testApp.app.inject({
      method: 'GET',
      url: '/v1/admin/settings/general',
      cookies: admin.cookies,
    });
    const group = SettingsGroupBody.parse(response.json()).data;
    await sent('PUT', '/v1/admin/settings/general', {
      values: group.values,
      updatedAt: group.updatedAt,
    });
    // The site name and tagline fill the title templates of every page's `seo` block (P4-FE-14).
    expect(testApp.cacheRefreshes).toEqual([['settings', 'seo']]);
  });
});

describe('media changes', () => {
  async function imageAsset() {
    return database.client.mediaAsset.create({
      data: {
        kind: 'IMAGE',
        status: 'READY',
        storagePrefix: `media/${unique()}/`,
        originalFileName: 'image.png',
        mimeType: 'image/png',
        sizeBytes: 100n,
        checksumSha256: '0'.repeat(64),
      },
    });
  }

  async function changeAltText(assetId: string, altText: string): Promise<void> {
    const row = await database.client.mediaAsset.findUniqueOrThrow({ where: { id: assetId } });
    await sent('PATCH', `/v1/admin/media/${assetId}`, {
      altText,
      updatedAt: row.updatedAt.toISOString(),
    });
  }

  it('a new alt text refreshes the public game pages that show the file as a screenshot', async () => {
    const { game } = await publishedGame();
    const draft = (await readyGame()).game;
    const asset = await imageAsset();
    await database.client.gameMedia.createMany({
      data: [game.id, draft.id].map((gameId) => ({
        gameId,
        mediaAssetId: asset.id,
        role: 'SCREENSHOT' as const,
      })),
    });
    await changeAltText(asset.id, `Lap ${unique()}`);
    expect(testApp.cacheRefreshes).toEqual([[`game:${game.slug}`]]);
  });

  it('a new alt text refreshes the blog and a published post that features the file; a title does not', async () => {
    const asset = await imageAsset();
    const post = await database.client.blogPost.create({
      data: {
        slug: `post-${unique()}`,
        title: 'News',
        status: 'PUBLISHED',
        publishedAt: new Date(),
        featuredMediaId: asset.id,
      },
    });
    await database.client.blogPost.create({
      data: { slug: `post-${unique()}`, title: 'Draft', featuredMediaId: asset.id },
    });
    await changeAltText(asset.id, `Cover ${unique()}`);
    expect(testApp.cacheRefreshes).toEqual([['blog', `blog-post:${post.slug}`]]);

    testApp.cacheRefreshes.length = 0;
    const row = await database.client.mediaAsset.findUniqueOrThrow({ where: { id: asset.id } });
    await sent('PATCH', `/v1/admin/media/${asset.id}`, {
      title: 'Only for admins',
      updatedAt: row.updatedAt.toISOString(),
    });
    expect(testApp.cacheRefreshes).toEqual([]);
  });
});

describe('when the queue cannot be reached', () => {
  it('the change is still saved and answered, and the failure is logged as an error', async () => {
    const refusing: JobProducer = {
      enqueue<Payload extends z.ZodType>(spec: JobSpec<Payload>): Promise<string> {
        return Promise.reject(new Error(`Redis is down (${spec.name})`));
      },
      close: () => Promise.resolve(),
    };
    const app = await buildTestApp({
      database: database.client,
      redis,
      environment: STORAGE_ENV,
      jobs: refusing,
    });
    try {
      const { game } = await readyGame();
      const response = await send('POST', `/v1/admin/games/${game.id}/publish`, undefined, app);
      expect(response.statusCode, response.body).toBe(200);
      const row = await database.client.game.findUniqueOrThrow({ where: { id: game.id } });
      expect(row.status).toBe('PUBLISHED');
      expect(
        app.logLines.some(
          (line) =>
            line.level === 'error' &&
            String(line.msg).includes('revalidate-web-cache could not be queued'),
        ),
      ).toBe(true);
    } finally {
      await app.close();
    }
  });
});
