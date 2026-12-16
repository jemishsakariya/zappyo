/**
 * P2-BE-07: the media library and media uploads against a real database and the local Garage. The worker's
 * `process-image` job has its own tests (apps/worker/src/media-processing); here the queued jobs are
 * captured. Every test makes its own assets, so the tests do not depend on each other.
 */
import { randomBytes } from 'node:crypto';

import { createStorage, parseStorageConfig, storageKeys, type Storage } from '@zappyo/storage';
import {
  AdminMediaAssetDetailSchema,
  AdminMediaAssetSchema,
  CompletedUploadSchema,
  dataOf,
  ErrorBodySchema,
  listOf,
  SignedUploadUrlsSchema,
  SUPER_ADMIN_ROLE_KEY,
  UploadSessionSchema,
  type MediaKind,
  type MediaStatus,
} from '@zappyo/validation';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { buildTestApp, type TestApp } from '#test/helpers/build-test-app.js';
import { loginAsAdmin, type SignedInAdmin } from '#test/helpers/login-as-admin.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';

const database = useTestDatabase();
const redis = useTestRedis();
const STORAGE_ENV = inject('storageEnv');
const ASSETS_HOST = STORAGE_ENV.STORAGE_MEDIA_PUBLIC_BASE_URL;

const MIB = 1024 * 1024;
const SessionBody = dataOf(UploadSessionSchema);
const CompletedBody = dataOf(CompletedUploadSchema);
const DetailBody = dataOf(AdminMediaAssetDetailSchema);
const ListBody = listOf(AdminMediaAssetSchema);

let storage: Storage;

beforeAll(() => {
  storage = createStorage(parseStorageConfig(STORAGE_ENV));
});

afterAll(() => {
  storage.close();
});

function unique(): string {
  return randomBytes(6).toString('hex');
}

function send(
  testApp: TestApp,
  actor: SignedInAdmin,
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  url: string,
  payload?: object,
) {
  return testApp.app.inject({
    method,
    url,
    cookies: actor.cookies,
    ...(method === 'GET' ? {} : { headers: actor.writeHeaders }),
    ...(payload === undefined ? {} : { payload }),
  });
}

function errorCode(response: { json: () => unknown }): string {
  return ErrorBodySchema.parse(response.json()).error.code;
}

async function setUp(): Promise<{ testApp: TestApp; actor: SignedInAdmin }> {
  const testApp = await buildTestApp({
    database: database.client,
    redis,
    environment: STORAGE_ENV,
  });
  const actor = await loginAsAdmin(database.client, { roleKeys: [SUPER_ADMIN_ROLE_KEY] });
  return { testApp, actor };
}

/** A processed asset, as the worker leaves it: two WebP widths and one AVIF. */
async function createAsset(
  fields: {
    title?: string;
    kind?: MediaKind;
    status?: MediaStatus;
    originalFileName?: string;
  } = {},
) {
  const created = await database.client.mediaAsset.create({
    data: {
      kind: fields.kind ?? 'IMAGE',
      status: fields.status ?? 'READY',
      storagePrefix: '',
      originalFileName: fields.originalFileName ?? `photo-${unique()}.png`,
      mimeType: 'image/png',
      sizeBytes: 5_000n,
      checksumSha256: '',
      title: fields.title ?? '',
      width: 1280,
      height: 720,
    },
  });
  const key = (variant: string, format: string): string =>
    storageKeys.mediaVariant(created.id, created.createdAt, variant, format);
  return database.client.mediaAsset.update({
    where: { id: created.id },
    data: {
      storagePrefix: storageKeys.mediaPrefix(created.id, created.createdAt),
      variants: [
        { format: 'webp', width: 320, height: 180, sizeBytes: 900, key: key('w320', 'webp') },
        { format: 'webp', width: 1280, height: 720, sizeBytes: 9_000, key: key('w1280', 'webp') },
        { format: 'avif', width: 1280, height: 720, sizeBytes: 7_000, key: key('w1280', 'avif') },
      ],
    },
  });
}

async function createGame() {
  return database.client.game.create({
    data: {
      gameKey: `g${unique()}`,
      slug: `game-${unique()}`,
      title: `Game ${unique()}`,
      integrationMethod: 'ZIP_UPLOAD',
    },
  });
}

/** Opens a media session, sends the file in one part with the signed URL, and completes it. */
async function uploadMedia(
  testApp: TestApp,
  actor: SignedInAdmin,
  file: { fileName: string; mimeType: string; body: Buffer },
) {
  const opened = await send(testApp, actor, 'POST', '/v1/admin/upload-sessions', {
    purpose: 'MEDIA',
    kind: 'SINGLE_FILE',
    fileName: file.fileName,
    mimeType: file.mimeType,
    sizeBytes: file.body.length,
  });
  expect(opened.statusCode, opened.body).toBe(201);
  const session = SessionBody.parse(opened.json()).data;
  const signed = await send(
    testApp,
    actor,
    'POST',
    `/v1/admin/upload-sessions/${session.id}/parts`,
    { partNumbers: [1] },
  );
  const [url] = SignedUploadUrlsSchema.parse(signed.json()).data;
  if (url === undefined) {
    throw new Error('No URL was signed.');
  }
  const put = await fetch(url.url, { method: 'PUT', body: file.body });
  expect(put.status).toBe(200);
  const completed = await send(
    testApp,
    actor,
    'POST',
    `/v1/admin/upload-sessions/${session.id}/complete`,
    { parts: [{ partNumber: 1, etag: put.headers.get('etag') ?? '' }] },
  );
  return { session, completed };
}

describe('media uploads', () => {
  it('moves the file to the media bucket and queues processing for a PROCESSING asset', async () => {
    const { testApp, actor } = await setUp();
    const body = randomBytes(2_000);
    const { session, completed } = await uploadMedia(testApp, actor, {
      fileName: 'Hero Shot.png',
      mimeType: 'image/png',
      body,
    });
    expect(completed.statusCode, completed.body).toBe(202);
    const { mediaAssetId, buildId } = CompletedBody.parse(completed.json()).data;
    expect(buildId).toBeNull();
    if (mediaAssetId === null) {
      throw new Error('No media asset was created.');
    }

    const asset = await database.client.mediaAsset.findUniqueOrThrow({
      where: { id: mediaAssetId },
    });
    expect(asset).toMatchObject({
      kind: 'IMAGE',
      status: 'PROCESSING',
      originalFileName: 'Hero Shot.png',
      mimeType: 'image/png',
      sizeBytes: 2_000n,
      storagePrefix: storageKeys.mediaPrefix(mediaAssetId, asset.createdAt),
    });
    const original = await storage.headObject('media', `${asset.storagePrefix}original.png`);
    expect(original).toMatchObject({ size: 2_000, contentType: 'image/png' });
    expect(
      await storage.headObject('quarantine', `uploads/${session.id}/files/original`),
    ).toBeNull();
    expect(testApp.jobs).toEqual([{ name: 'process-image', payload: { mediaAssetId } }]);
    expect(
      await database.client.auditLog.count({
        where: { action: 'media.uploaded', entityId: mediaAssetId },
      }),
    ).toBe(1);
    await storage.deletePrefix('media', asset.storagePrefix);
    await testApp.close();
  });

  it('makes a GIF a GIF asset', async () => {
    const { testApp, actor } = await setUp();
    const { completed } = await uploadMedia(testApp, actor, {
      fileName: 'loop.gif',
      mimeType: 'image/gif',
      body: randomBytes(100),
    });
    const { mediaAssetId } = CompletedBody.parse(completed.json()).data;
    const asset = await database.client.mediaAsset.findUniqueOrThrow({
      where: { id: mediaAssetId ?? '' },
    });
    expect(asset.kind).toBe('GIF');
    expect(await storage.headObject('media', `${asset.storagePrefix}original.gif`)).not.toBeNull();
    await storage.deletePrefix('media', asset.storagePrefix);
    await testApp.close();
  });

  it('refuses a file above the media limit and a video, and needs media.manage', async () => {
    const { testApp, actor } = await setUp();
    const image = {
      purpose: 'MEDIA',
      kind: 'SINGLE_FILE',
      fileName: 'big.png',
      mimeType: 'image/png',
      sizeBytes: 51 * MIB,
    };
    const tooLarge = await send(testApp, actor, 'POST', '/v1/admin/upload-sessions', image);
    expect(tooLarge.statusCode).toBe(413);
    expect(ErrorBodySchema.parse(tooLarge.json()).error.details).toEqual({
      maxBytes: 50 * MIB,
    });
    const video = await send(testApp, actor, 'POST', '/v1/admin/upload-sessions', {
      ...image,
      mimeType: 'video/webm',
      sizeBytes: 100,
    });
    expect(video.statusCode).toBe(422);
    const uploader = await loginAsAdmin(database.client, { permissions: ['builds.upload'] });
    const refused = await send(testApp, uploader, 'POST', '/v1/admin/upload-sessions', {
      ...image,
      sizeBytes: 100,
    });
    expect(refused.statusCode).toBe(403);
    await testApp.close();
  });
});

describe('the media library', () => {
  it('lists with filters and search, and gives URLs on the assets host', async () => {
    const { testApp, actor } = await setUp();
    const marker = unique();
    const image = await createAsset({ title: `Sunset ${marker}` });
    await createAsset({ kind: 'GIF', originalFileName: `dance-${marker}.gif` });
    await createAsset({ status: 'PROCESSING', title: `Pending ${marker}` });
    const deleted = await createAsset({ title: `Gone ${marker}` });
    await database.client.mediaAsset.update({
      where: { id: deleted.id },
      data: { deletedAt: new Date() },
    });

    const all = ListBody.parse(
      (await send(testApp, actor, 'GET', `/v1/admin/media?q=${marker}&sort=title`)).json(),
    );
    expect(all.meta.total).toBe(3);
    const gifs = ListBody.parse(
      (await send(testApp, actor, 'GET', `/v1/admin/media?q=${marker}&kind=GIF`)).json(),
    );
    expect(gifs.data.map((asset) => asset.kind)).toEqual(['GIF']);
    const processing = ListBody.parse(
      (await send(testApp, actor, 'GET', `/v1/admin/media?q=${marker}&status=PROCESSING`)).json(),
    );
    expect(processing.data.map((asset) => asset.title)).toEqual([`Pending ${marker}`]);

    const sunset = all.data.find((asset) => asset.id === image.id);
    expect(sunset?.url).toBe(
      `${ASSETS_HOST}/${storageKeys.mediaVariant(image.id, image.createdAt, 'w1280', 'webp')}`,
    );
    expect(sunset?.variants).toHaveLength(3);
    expect(
      sunset?.variants.every((variant) => variant.url.startsWith(`${ASSETS_HOST}/media/`)),
    ).toBe(true);
    await testApp.close();
  });

  it('shows where an asset is used, and edits alt text with a stale check', async () => {
    const { testApp, actor } = await setUp();
    const asset = await createAsset();
    const game = await createGame();
    await database.client.gameMedia.create({
      data: { gameId: game.id, mediaAssetId: asset.id, role: 'THUMBNAIL' },
    });
    const category = await database.client.category.create({
      data: { slug: `c-${unique()}`, name: 'Puzzle', iconMediaId: asset.id },
    });

    const detail = DetailBody.parse(
      (await send(testApp, actor, 'GET', `/v1/admin/media/${asset.id}`)).json(),
    ).data;
    expect(detail.usage).toEqual([
      { type: 'GAME', id: game.id, title: game.title, role: 'THUMBNAIL' },
      { type: 'CATEGORY', id: category.id, title: 'Puzzle', role: 'ICON' },
    ]);

    const changed = await send(testApp, actor, 'PATCH', `/v1/admin/media/${asset.id}`, {
      altText: '  A red car  ',
      updatedAt: detail.updatedAt,
    });
    expect(changed.statusCode, changed.body).toBe(200);
    expect(DetailBody.parse(changed.json()).data.altText).toBe('A red car');
    const stale = await send(testApp, actor, 'PATCH', `/v1/admin/media/${asset.id}`, {
      title: 'Too late',
      updatedAt: detail.updatedAt,
    });
    expect(stale.statusCode).toBe(409);
    expect(errorCode(stale)).toBe('STALE_UPDATE');
    expect(
      await database.client.auditLog.count({
        where: { action: 'media.updated', entityId: asset.id },
      }),
    ).toBe(1);
    await testApp.close();
  });

  it('refuses to delete an asset in use, and deletes an unused one with its files queued', async () => {
    const { testApp, actor } = await setUp();
    const used = await createAsset();
    await database.client.category.create({
      data: { slug: `c-${unique()}`, name: 'Racing', bannerMediaId: used.id },
    });
    const refused = await send(testApp, actor, 'DELETE', `/v1/admin/media/${used.id}`);
    expect(refused.statusCode).toBe(422);
    expect(errorCode(refused)).toBe('MEDIA_IN_USE');
    expect(ErrorBodySchema.parse(refused.json()).error.details).toMatchObject({
      usage: [{ type: 'CATEGORY', role: 'BANNER' }],
    });

    const cover = await createAsset();
    await database.client.collection.create({
      data: { slug: `c-${unique()}`, title: 'Best racing', coverMediaId: cover.id },
    });
    const coverRefused = await send(testApp, actor, 'DELETE', `/v1/admin/media/${cover.id}`);
    expect(coverRefused.statusCode).toBe(422);
    expect(ErrorBodySchema.parse(coverRefused.json()).error.details).toMatchObject({
      usage: [{ type: 'COLLECTION', role: 'COVER', title: 'Best racing' }],
    });

    const unused = await createAsset();
    const removed = await send(testApp, actor, 'DELETE', `/v1/admin/media/${unused.id}`);
    expect(removed.statusCode).toBe(204);
    const row = await database.client.mediaAsset.findUniqueOrThrow({ where: { id: unused.id } });
    expect(row.deletedAt).not.toBeNull();
    expect(testApp.jobs).toEqual([
      { name: 'delete-media-files', payload: { mediaAssetId: unused.id } },
    ]);
    expect((await send(testApp, actor, 'GET', `/v1/admin/media/${unused.id}`)).statusCode).toBe(
      404,
    );
    expect(
      await database.client.auditLog.count({
        where: { action: 'media.deleted', entityId: unused.id },
      }),
    ).toBe(1);
    await testApp.close();
  });

  it('lets the forms with a media picker list the library, and needs media.manage for the rest', async () => {
    const { testApp } = await setUp();
    const asset = await createAsset();
    const editor = await loginAsAdmin(database.client, { permissions: ['games.edit'] });
    const categories = await loginAsAdmin(database.client, { permissions: ['categories.manage'] });
    const collections = await loginAsAdmin(database.client, {
      permissions: ['collections.manage'],
    });
    const seo = await loginAsAdmin(database.client, { permissions: ['seo.manage'] });
    const viewer = await loginAsAdmin(database.client, { permissions: ['games.view'] });
    const lists = await Promise.all(
      [editor, categories, collections, seo, viewer].map(async (admin) =>
        send(testApp, admin, 'GET', '/v1/admin/media'),
      ),
    );
    expect(lists.map((response) => response.statusCode)).toEqual([200, 200, 200, 200, 403]);
    const attempts = await Promise.all([
      send(testApp, editor, 'GET', `/v1/admin/media/${asset.id}`),
      send(testApp, editor, 'PATCH', `/v1/admin/media/${asset.id}`, {
        title: 'x',
        updatedAt: asset.updatedAt.toISOString(),
      }),
      send(testApp, editor, 'DELETE', `/v1/admin/media/${asset.id}`),
    ]);
    expect(attempts.map((response) => response.statusCode)).toEqual([403, 403, 403]);
    await testApp.close();
  });
});
