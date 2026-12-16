/**
 * P3-BE-05: collections against a real database — admin create, change, publish, game list and delete with
 * the stale-edit check and the audit log; the public list and page, which keep the admins' order and leave
 * out draft collections and games the public cannot see; permission refusals.
 */
import { randomBytes } from 'node:crypto';

import {
  AdminCollectionSchema,
  AdminCollectionSummarySchema,
  dataOf,
  ErrorBodySchema,
  listOf,
  PublicCollectionListItemSchema,
  PublicCollectionPageSchema,
  SUPER_ADMIN_ROLE_KEY,
  type AdminCollection,
} from '@zappyo/validation';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { buildTestApp, type TestApp } from '#test/helpers/build-test-app.js';
import { createReadyGame } from '#test/helpers/factories/index.js';
import { loginAsAdmin, type SignedInAdmin } from '#test/helpers/login-as-admin.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';

const database = useTestDatabase();
const redis = useTestRedis();
const STORAGE_ENV = inject('storageEnv');
const CollectionBody = dataOf(AdminCollectionSchema);
const CollectionsBody = listOf(AdminCollectionSummarySchema);
const PublicListBody = listOf(PublicCollectionListItemSchema);

let testApp: TestApp;
let admin: SignedInAdmin;
let categoryId: string;

beforeAll(async () => {
  testApp = await buildTestApp({ database: database.client, redis, environment: STORAGE_ENV });
  admin = await loginAsAdmin(database.client, { roleKeys: [SUPER_ADMIN_ROLE_KEY] });
  categoryId = (
    await database.client.category.create({ data: { slug: 'collected', name: 'Collected' } })
  ).id;
});

afterAll(async () => {
  await testApp.close();
});

function unique(): string {
  return randomBytes(5).toString('hex');
}

function send(
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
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

async function createCollection(body: object = {}): Promise<AdminCollection> {
  const response = ok(
    await send('POST', '/v1/admin/collections', { title: `Picks ${unique()}`, ...body }),
    201,
  );
  return CollectionBody.parse(response.json()).data;
}

/** A published game, or a ready draft with `publish: false`. */
async function makeGame(title: string, { publish = true } = {}) {
  const game = await createReadyGame(database.client, {
    adminUserId: admin.adminUserId,
    categoryId,
    title,
  });
  if (publish) {
    ok(await send('POST', `/v1/admin/games/${game.id}/publish`));
  }
  return game;
}

async function setGames(collection: AdminCollection, gameIds: readonly string[]) {
  const response = ok(
    await send('PUT', `/v1/admin/collections/${collection.id}/games`, {
      gameIds,
      updatedAt: collection.updatedAt,
    }),
  );
  return CollectionBody.parse(response.json()).data;
}

async function publish(collection: AdminCollection) {
  const response = ok(
    await send('PATCH', `/v1/admin/collections/${collection.id}`, {
      status: 'PUBLISHED',
      updatedAt: collection.updatedAt,
    }),
  );
  return CollectionBody.parse(response.json()).data;
}

describe('admin collections', () => {
  it('creates a draft with a slug from the title, a clean description and an audit entry', async () => {
    const cover = await database.client.mediaAsset.create({
      data: {
        kind: 'IMAGE',
        status: 'READY',
        storagePrefix: `media/${unique()}/`,
        originalFileName: 'cover.png',
        mimeType: 'image/png',
        sizeBytes: 100n,
        checksumSha256: '0'.repeat(64),
        altText: 'Cars on a track',
      },
    });
    const title = `Best Racing ${unique()}`;

    const created = await createCollection({
      title,
      descriptionHtml: '<p>Fast <script>alert(1)</script>cars</p>',
      coverMediaId: cover.id,
    });

    expect(created).toMatchObject({
      slug: title.toLowerCase().replaceAll(' ', '-'),
      status: 'DRAFT',
      publishedAt: null,
      gamesCount: 0,
      games: [],
      cover: { id: cover.id, altText: 'Cars on a track' },
    });
    expect(created.descriptionHtml).toBe('<p>Fast cars</p>');
    expect(
      await database.client.auditLog.count({
        where: { action: 'collections.created', entityId: created.id },
      }),
    ).toBe(1);
  });

  it('refuses a taken slug, a cover that is not an image, and a stale edit', async () => {
    const first = await createCollection();
    const taken = await send('POST', '/v1/admin/collections', { title: 'Other', slug: first.slug });
    expect(taken.statusCode).toBe(409);
    expect(errorCode(taken)).toBe('SLUG_TAKEN');

    const noCover = await send('POST', '/v1/admin/collections', {
      title: 'No cover',
      coverMediaId: '01a279cd-0000-7000-8000-000000000000',
    });
    expect(noCover.statusCode).toBe(400);

    ok(
      await send('PATCH', `/v1/admin/collections/${first.id}`, {
        title: 'Renamed',
        updatedAt: first.updatedAt,
      }),
    );
    const stale = await send('PATCH', `/v1/admin/collections/${first.id}`, {
      title: 'Again',
      updatedAt: first.updatedAt,
    });
    expect(stale.statusCode).toBe(409);
    expect(errorCode(stale)).toBe('STALE_UPDATE');
  });

  it('keeps the game list in the order saved, marks games players cannot see, and moves updatedAt', async () => {
    const collection = await createCollection();
    const [first, second, draft] = await Promise.all([
      makeGame('First pick'),
      makeGame('Second pick'),
      makeGame('Draft pick', { publish: false }),
    ]);

    const saved = await setGames(collection, [second.id, draft.id, first.id]);

    expect(saved.games.map((game) => [game.id, game.isVisibleToPlayers])).toEqual([
      [second.id, true],
      [draft.id, false],
      [first.id, true],
    ]);
    expect(saved.gamesCount).toBe(3);
    expect(saved.updatedAt).not.toBe(collection.updatedAt);
    const read = CollectionBody.parse(
      ok(await send('GET', `/v1/admin/collections/${collection.id}`)).json(),
    ).data;
    expect(read.games.map((game) => game.id)).toEqual([second.id, draft.id, first.id]);

    const reordered = await setGames(saved, [first.id, second.id]);
    expect(reordered.games.map((game) => game.id)).toEqual([first.id, second.id]);
    const stale = await send('PUT', `/v1/admin/collections/${collection.id}/games`, {
      gameIds: [],
      updatedAt: saved.updatedAt,
    });
    expect(stale.statusCode).toBe(409);
    expect(
      await database.client.auditLog.count({
        where: { action: 'collections.games_replaced', entityId: collection.id },
      }),
    ).toBe(2);
  });

  it('refuses unknown games and games in the bin; a binned game keeps its link and returns at the end', async () => {
    const collection = await createCollection();
    const [kept, binned] = await Promise.all([makeGame('Kept'), makeGame('Binned')]);
    const saved = await setGames(collection, [binned.id, kept.id]);

    const unknown = await send('PUT', `/v1/admin/collections/${collection.id}/games`, {
      gameIds: ['01a279cd-0000-7000-8000-000000000001'],
      updatedAt: saved.updatedAt,
    });
    expect(unknown.statusCode).toBe(400);

    ok(await send('POST', `/v1/admin/games/${binned.id}/unpublish`));
    ok(await send('DELETE', `/v1/admin/games/${binned.id}`), 204);
    const withoutBinned = CollectionBody.parse(
      ok(await send('GET', `/v1/admin/collections/${collection.id}`)).json(),
    ).data;
    expect(withoutBinned.games.map((game) => game.id)).toEqual([kept.id]);
    expect(withoutBinned.gamesCount).toBe(1);
    const refused = await send('PUT', `/v1/admin/collections/${collection.id}/games`, {
      gameIds: [kept.id, binned.id],
      updatedAt: withoutBinned.updatedAt,
    });
    expect(refused.statusCode).toBe(400);

    const resaved = await setGames(withoutBinned, [kept.id]);
    ok(await send('POST', `/v1/admin/games/${binned.id}/restore`));
    const restored = CollectionBody.parse(
      ok(await send('GET', `/v1/admin/collections/${resaved.id}`)).json(),
    ).data;
    expect(restored.games.map((game) => game.id)).toEqual([kept.id, binned.id]);
  });

  it('lists and searches collections, filtered by status', async () => {
    const word = unique();
    const draft = await createCollection({ title: `Draft ${word}` });
    const published = await publish(await createCollection({ title: `Live ${word}` }));

    const all = CollectionsBody.parse(
      ok(await send('GET', `/v1/admin/collections?q=${word}`)).json(),
    );
    expect(all.data.map((item) => item.id)).toEqual([published.id, draft.id]);
    expect(all.meta.total).toBe(2);
    const drafts = CollectionsBody.parse(
      ok(await send('GET', `/v1/admin/collections?q=${word}&status=DRAFT&sort=title`)).json(),
    );
    expect(drafts.data.map((item) => item.id)).toEqual([draft.id]);
  });

  it('deletes a collection: gone for admins and the public, slug free again', async () => {
    const collection = await publish(await createCollection());
    ok(await send('DELETE', `/v1/admin/collections/${collection.id}`), 204);

    expect((await send('GET', `/v1/admin/collections/${collection.id}`)).statusCode).toBe(404);
    expect((await getPublic(`/v1/collections/${collection.slug}`)).statusCode).toBe(404);
    await createCollection({ title: 'Reused', slug: collection.slug });
    expect(
      await database.client.auditLog.count({
        where: { action: 'collections.deleted', entityId: collection.id },
      }),
    ).toBe(1);
  });

  it('needs collections.manage, and a session', async () => {
    const collection = await createCollection();
    const editor = await loginAsAdmin(database.client, { permissions: ['games.edit'] });
    const attempts = await Promise.all([
      send('GET', '/v1/admin/collections', undefined, editor),
      send('POST', '/v1/admin/collections', { title: 'Nope' }, editor),
      send('GET', `/v1/admin/collections/${collection.id}`, undefined, editor),
      send(
        'PATCH',
        `/v1/admin/collections/${collection.id}`,
        { title: 'x', updatedAt: collection.updatedAt },
        editor,
      ),
      send(
        'PUT',
        `/v1/admin/collections/${collection.id}/games`,
        { gameIds: [], updatedAt: collection.updatedAt },
        editor,
      ),
      send('DELETE', `/v1/admin/collections/${collection.id}`, undefined, editor),
    ]);
    expect(attempts.map((response) => response.statusCode)).toEqual([403, 403, 403, 403, 403, 403]);
    expect((await getPublic('/v1/admin/collections')).statusCode).toBe(401);

    const manager = await loginAsAdmin(database.client, { permissions: ['collections.manage'] });
    expect((await send('GET', '/v1/admin/collections', undefined, manager)).statusCode).toBe(200);
  });

  it('lets an SEO Manager read one collection, and change nothing (decision 0025 point 3)', async () => {
    const collection = await createCollection();
    const seoManager = await loginAsAdmin(database.client, { permissions: ['seo.manage'] });
    const read = ok(
      await send('GET', `/v1/admin/collections/${collection.id}`, undefined, seoManager),
    );
    expect(CollectionBody.parse(read.json()).data.id).toBe(collection.id);
    const attempts = await Promise.all([
      send('GET', '/v1/admin/collections', undefined, seoManager),
      send(
        'PATCH',
        `/v1/admin/collections/${collection.id}`,
        { title: 'x', updatedAt: collection.updatedAt },
        seoManager,
      ),
      send('DELETE', `/v1/admin/collections/${collection.id}`, undefined, seoManager),
    ]);
    expect(attempts.map((response) => response.statusCode)).toEqual([403, 403, 403]);
  });
});

describe('public collections', () => {
  it('shows a published collection’s public games in the admins’ order, a page at a time', async () => {
    const [one, two, three] = await Promise.all([
      makeGame('Alpha'),
      makeGame('Bravo'),
      makeGame('Charlie'),
    ]);
    const hidden = await makeGame('Hidden draft', { publish: false });
    const disabled = await makeGame('Disabled');
    ok(await send('POST', `/v1/admin/games/${disabled.id}/disable`, { reason: 'Broken.' }));
    const collection = await publish(
      await setGames(await createCollection({ descriptionHtml: '<p>Our picks</p>' }), [
        three.id,
        hidden.id,
        one.id,
        disabled.id,
        two.id,
      ]),
    );

    const response = await getPublic(`/v1/collections/${collection.slug}?pageSize=2`);
    expect(response.statusCode, response.body).toBe(200);
    expect(response.headers['cache-control']).toBe('public, max-age=60');
    const page = PublicCollectionPageSchema.parse(response.json());
    expect(page.data).toMatchObject({
      slug: collection.slug,
      title: collection.title,
      descriptionHtml: '<p>Our picks</p>',
      gamesCount: 3,
    });
    expect(page.data.games.map((game) => game.slug)).toEqual([three.slug, one.slug]);
    expect(page.meta).toEqual({ page: 1, pageSize: 2, total: 3, totalPages: 2 });
    const second = PublicCollectionPageSchema.parse(
      (await getPublic(`/v1/collections/${collection.slug}?pageSize=2&page=2`)).json(),
    );
    expect(second.data.games.map((game) => game.slug)).toEqual([two.slug]);
    expect(JSON.stringify(page)).not.toContain(collection.id);
  });

  it('answers 404 for a draft, a collection moved back to draft and an unknown slug; publishedAt stays', async () => {
    const draft = await createCollection();
    expect((await getPublic(`/v1/collections/${draft.slug}`)).statusCode).toBe(404);

    const published = await publish(await createCollection());
    expect((await getPublic(`/v1/collections/${published.slug}`)).statusCode).toBe(200);
    const back = CollectionBody.parse(
      ok(
        await send('PATCH', `/v1/admin/collections/${published.id}`, {
          status: 'DRAFT',
          updatedAt: published.updatedAt,
        }),
      ).json(),
    ).data;
    expect(back.publishedAt).toBe(published.publishedAt);
    const gone = await getPublic(`/v1/collections/${published.slug}`);
    expect(gone.statusCode).toBe(404);
    expect(gone.headers['cache-control']).toBe('no-store');
    expect((await getPublic('/v1/collections/no-such-collection')).statusCode).toBe(404);
    expect((await getPublic('/v1/collections/Not_A_Slug')).statusCode).toBe(400);
  });

  it('lists published collections only, newest first, with public game counts', async () => {
    const game = await makeGame('Listed');
    const draftGame = await makeGame('Not listed', { publish: false });
    const older = await publish(await setGames(await createCollection(), [game.id, draftGame.id]));
    const draft = await createCollection();
    const newer = await publish(await createCollection());

    const response = await getPublic('/v1/collections?pageSize=100');
    expect(response.headers['cache-control']).toBe('public, max-age=60');
    const list = PublicListBody.parse(response.json());
    const slugs = list.data.map((item) => item.slug);
    expect(slugs).not.toContain(draft.slug);
    expect(slugs.indexOf(newer.slug)).toBeLessThan(slugs.indexOf(older.slug));
    expect(list.data.find((item) => item.slug === older.slug)).toMatchObject({
      gamesCount: 1,
      coverUrl: null,
      isIndexable: true,
    });
  });
});
