/**
 * P2-BE-21: the publication workflow against a real database and Redis — publish, the publish check,
 * schedule and the scheduled run, hide, archive, emergency disable — and the game-origin answer following
 * each change at once. Every test makes its own games and catalogue entries.
 */
import { randomBytes } from 'node:crypto';

import {
  AdminGameSchema,
  dataOf,
  ErrorBodySchema,
  PublishCheckSchema,
  RuntimeConfigSchema,
  ScheduledPublishResultSchema,
  SUPER_ADMIN_ROLE_KEY,
  type AdminGame,
  type GameStatus,
} from '@zappyo/validation';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { createManualClock } from '../../common/time/clock.js';
import { buildTestApp, TEST_INTERNAL_SECRET, type TestApp } from '#test/helpers/build-test-app.js';
import { loginAsAdmin, type SignedInAdmin } from '#test/helpers/login-as-admin.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';

const database = useTestDatabase();
const redis = useTestRedis();
const STORAGE_ENV = inject('storageEnv');
const DOMAIN = (STORAGE_ENV.GAME_DOMAIN ?? '').replace(/:\d+$/, '');
const MINUTE = 60_000;
const UNKNOWN_ID = '0190f0f0-0000-7000-8000-00000000000b';

const GameBody = dataOf(AdminGameSchema);
const CheckBody = dataOf(PublishCheckSchema);
const ScheduledBody = dataOf(ScheduledPublishResultSchema);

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

function unique(): string {
  return randomBytes(5).toString('hex');
}

function post(url: string, payload?: object, actor = admin) {
  return testApp.app.inject({
    method: 'POST',
    url,
    cookies: actor.cookies,
    headers: actor.writeHeaders,
    ...(payload === undefined ? {} : { payload }),
  });
}

function act(gameId: string, action: string, payload?: object, actor = admin) {
  return post(`/v1/admin/games/${gameId}/${action}`, payload, actor);
}

async function acted(gameId: string, action: string, payload?: object): Promise<AdminGame> {
  const response = await act(gameId, action, payload);
  expect(response.statusCode, response.body).toBe(200);
  return GameBody.parse(response.json()).data;
}

function errorOf(response: { json: () => unknown }) {
  return ErrorBodySchema.parse(response.json()).error;
}

async function publishCheck(gameId: string) {
  const response = await testApp.app.inject({
    method: 'GET',
    url: `/v1/admin/games/${gameId}/publish-check`,
    cookies: admin.cookies,
  });
  expect(response.statusCode, response.body).toBe(200);
  return CheckBody.parse(response.json()).data;
}

async function createAsset() {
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

/** A game that meets every publish requirement, in a category and a tag of its own. */
async function createReadyGame(status: GameStatus = 'DRAFT') {
  const category = await database.client.category.create({
    data: { slug: `category-${unique()}`, name: 'Racing' },
  });
  const tag = await database.client.tag.create({ data: { slug: `tag-${unique()}`, name: 'Cars' } });
  const game = await database.client.game.create({
    data: {
      gameKey: `g${unique()}`,
      slug: `game-${unique()}`,
      title: 'Car Racing',
      integrationMethod: 'ZIP_UPLOAD',
      status,
      shortDescription: 'Race cars.',
      longDescriptionHtml: '<p>Race cars around the track.</p>',
      primaryCategoryId: category.id,
      licenseInfo: 'Licensed from the developer.',
      isLicenseConfirmed: true,
      supportedDevices: ['DESKTOP', 'PHONE'],
      ...(status === 'PUBLISHED' ? { publishedAt: new Date() } : {}),
    },
  });
  await database.client.gameCategory.create({ data: { gameId: game.id, categoryId: category.id } });
  await database.client.gameTag.create({ data: { gameId: game.id, tagId: tag.id } });
  for (const role of ['ICON', 'THUMBNAIL'] as const) {
    const asset = await createAsset();
    await database.client.gameMedia.create({
      data: { gameId: game.id, mediaAssetId: asset.id, role },
    });
  }
  const build = await database.client.gameBuild.create({
    data: {
      gameId: game.id,
      versionNumber: 1,
      status: 'READY',
      storagePrefix: 'games/unused/',
      entryPoint: 'index.html',
      detectedGameType: 'HTML5',
      uploadedByAdminId: admin.adminUserId,
    },
  });
  await database.client.game.update({ where: { id: game.id }, data: { activeBuildId: build.id } });
  await database.client.gameRuntimeConfig.create({ data: { gameId: game.id } });
  return { game, build, category, tag };
}

async function gameRow(gameId: string) {
  return database.client.game.findUniqueOrThrow({ where: { id: gameId } });
}

async function counts(categoryId: string, tagId: string): Promise<[number, number]> {
  const category = await database.client.category.findUniqueOrThrow({ where: { id: categoryId } });
  const tag = await database.client.tag.findUniqueOrThrow({ where: { id: tagId } });
  return [Number(category.gamesCount), Number(tag.gamesCount)];
}

async function auditsOf(gameId: string, action?: string) {
  return database.client.auditLog.findMany({
    where: { entityId: gameId, ...(action === undefined ? {} : { action }) },
    orderBy: { createdAt: 'asc' },
  });
}

/** The proxy's question for the game's entry page; `204` serves it, `403` refuses it. */
async function originCheck(gameKey: string, buildId: string) {
  return testApp.app.inject({
    method: 'GET',
    url: '/internal/game-origin-check',
    headers: {
      'x-internal-secret': TEST_INTERNAL_SECRET,
      'x-zappyo-host': `${gameKey}.${DOMAIN}`,
      'x-zappyo-game-key': gameKey,
      'x-zappyo-build-id': buildId,
      'x-zappyo-file-path': 'index.html',
    },
  });
}

async function runScheduled(secret: string | null = TEST_INTERNAL_SECRET) {
  return testApp.app.inject({
    method: 'POST',
    url: '/internal/publish-scheduled',
    headers: secret === null ? {} : { 'x-internal-secret': secret },
  });
}

async function scheduledRun() {
  const response = await runScheduled();
  expect(response.statusCode, response.body).toBe(200);
  expect(response.headers['cache-control']).toBe('no-store');
  return ScheduledBody.parse(response.json()).data;
}

describe('GET …/publish-check', () => {
  it('lists every missing requirement of a new draft by name, and nothing for a ready game', async () => {
    const created = await post('/v1/admin/games', {
      title: `New ${unique()}`,
      integrationMethod: 'ZIP_UPLOAD',
    });
    const draft = GameBody.parse(created.json()).data;
    expect(await publishCheck(draft.id)).toEqual({
      isReady: false,
      missing: [
        'shortDescription',
        'longDescription',
        'primaryCategory',
        'licenseInfo',
        'licenseConfirmed',
        'icon',
        'thumbnail',
        'activeBuild',
        'supportedDevices',
        'orientation',
      ],
    });

    const { game } = await createReadyGame();
    expect(await publishCheck(game.id)).toEqual({ isReady: true, missing: [] });
  });

  it('counts only a ready icon, and only a ready active build with its files', async () => {
    const { game, build } = await createReadyGame();
    const icon = await database.client.gameMedia.findFirstOrThrow({
      where: { gameId: game.id, role: 'ICON' },
    });
    await database.client.mediaAsset.update({
      where: { id: icon.mediaAssetId },
      data: { status: 'PROCESSING' },
    });
    await database.client.gameBuild.update({
      where: { id: build.id },
      data: { filesDeletedAt: new Date() },
    });
    expect((await publishCheck(game.id)).missing).toEqual(['icon', 'activeBuild']);
  });

  it('answers 404 for an unknown game', async () => {
    const response = await testApp.app.inject({
      method: 'GET',
      url: `/v1/admin/games/${UNKNOWN_ID}/publish-check`,
      cookies: admin.cookies,
    });
    expect(response.statusCode).toBe(404);
  });
});

describe('POST …/publish', () => {
  it('publishes a ready game, counts it in its category and tag, audits it and serves it at once', async () => {
    const { game, build, category, tag } = await createReadyGame();
    // The refusal is now cached for 10 seconds; publishing must clear it.
    expect((await originCheck(game.gameKey, build.id)).statusCode).toBe(403);

    const published = await acted(game.id, 'publish');

    expect(published.status).toBe('PUBLISHED');
    expect(published.publishedAt).toBe(clock.now().toISOString());
    expect(await counts(category.id, tag.id)).toEqual([1, 1]);
    expect((await originCheck(game.gameKey, build.id)).statusCode).toBe(204);
    const [entry] = await auditsOf(game.id, 'games.published');
    expect(entry).toMatchObject({
      adminUserId: admin.adminUserId,
      entityType: 'game',
      summary: 'Published game Car Racing',
      details: {
        before: { status: 'DRAFT', scheduledPublishAt: null },
        after: { status: 'PUBLISHED', scheduledPublishAt: null },
      },
    });
  });

  it('answers 422 GAME_NOT_READY with the missing list and changes nothing', async () => {
    const { game } = await createReadyGame();
    await database.client.game.update({
      where: { id: game.id },
      data: { isLicenseConfirmed: false, supportedDevices: [] },
    });
    await database.client.gameRuntimeConfig.delete({ where: { gameId: game.id } });

    const response = await act(game.id, 'publish');

    expect(response.statusCode).toBe(422);
    expect(errorOf(response)).toMatchObject({
      code: 'GAME_NOT_READY',
      details: { isReady: false, missing: ['licenseConfirmed', 'supportedDevices', 'orientation'] },
    });
    expect((await gameRow(game.id)).status).toBe('DRAFT');
    expect(await auditsOf(game.id)).toHaveLength(0);
  });

  it('lets only one of two publishes at once win', async () => {
    for (let round = 0; round < 3; round += 1) {
      const { game, category, tag } = await createReadyGame();
      const responses = await Promise.all([act(game.id, 'publish'), act(game.id, 'publish')]);
      expect(responses.map((response) => response.statusCode).sort()).toEqual([200, 409]);
      const refused = responses.find((response) => response.statusCode === 409);
      expect(refused === undefined ? null : errorOf(refused)).toMatchObject({
        code: 'INVALID_STATE_TRANSITION',
        message: 'This game is already published.',
      });
      expect(await auditsOf(game.id, 'games.published')).toHaveLength(1);
      expect(await counts(category.id, tag.id)).toEqual([1, 1]);
    }
  });

  it('keeps the first publish time when a hidden game is published again', async () => {
    const { game, build, category, tag } = await createReadyGame();
    const first = await acted(game.id, 'publish');
    expect((await originCheck(game.gameKey, build.id)).statusCode).toBe(204);

    clock.advance(5 * MINUTE);
    const hidden = await acted(game.id, 'unpublish');
    expect(hidden.status).toBe('HIDDEN');
    expect(await counts(category.id, tag.id)).toEqual([0, 0]);
    expect((await originCheck(game.gameKey, build.id)).statusCode).toBe(403);
    expect(errorOf(await act(game.id, 'unpublish')).code).toBe('INVALID_STATE_TRANSITION');

    const again = await acted(game.id, 'publish');
    expect(again.publishedAt).toBe(first.publishedAt);
    expect(await counts(category.id, tag.id)).toEqual([1, 1]);
    expect((await auditsOf(game.id)).map((entry) => entry.action)).toEqual([
      'games.published',
      'games.unpublished',
      'games.published',
    ]);
  });

  it('answers 404 for an unknown game and a game in the bin', async () => {
    const { game } = await createReadyGame();
    await database.client.game.update({ where: { id: game.id }, data: { deletedAt: new Date() } });
    for (const gameId of [UNKNOWN_ID, game.id]) {
      const response = await act(gameId, 'publish');
      expect(response.statusCode).toBe(404);
      expect(errorOf(response).code).toBe('NOT_FOUND');
    }
  });
});

describe('review and archive', () => {
  it('sends a draft for review with games.edit; publishing needs games.publish', async () => {
    const { game } = await createReadyGame();
    const editor = await loginAsAdmin(database.client, {
      permissions: ['games.view', 'games.edit'],
    });

    const response = await act(game.id, 'submit-for-review', undefined, editor);
    expect(response.statusCode, response.body).toBe(200);
    expect(GameBody.parse(response.json()).data.status).toBe('IN_REVIEW');
    expect(errorOf(await act(game.id, 'submit-for-review')).message).toBe(
      'Only a draft can be sent for review.',
    );
    for (const action of ['publish', 'unpublish', 'archive', 'cancel-schedule']) {
      expect((await act(game.id, action, undefined, editor)).statusCode, action).toBe(403);
    }
    expect((await act(game.id, 'publish')).statusCode).toBe(200);
  });

  it('archives a published game, which leaves the catalogue, and can publish it again', async () => {
    const { game, build, category, tag } = await createReadyGame();
    await acted(game.id, 'publish');

    expect((await acted(game.id, 'archive')).status).toBe('ARCHIVED');
    expect(await counts(category.id, tag.id)).toEqual([0, 0]);
    expect((await originCheck(game.gameKey, build.id)).statusCode).toBe(403);
    expect(errorOf(await act(game.id, 'archive')).message).toBe('This game is already archived.');

    expect((await acted(game.id, 'publish')).status).toBe('PUBLISHED');
    expect(await counts(category.id, tag.id)).toEqual([1, 1]);
  });

  it('archives a draft without touching the catalogue counts', async () => {
    const { game, category, tag } = await createReadyGame();
    await database.client.category.update({
      where: { id: category.id },
      data: { gamesCount: 7 },
    });
    expect((await acted(game.id, 'archive')).status).toBe('ARCHIVED');
    expect(await counts(category.id, tag.id)).toEqual([7, 0]);
  });
});

describe('POST …/schedule and the scheduled run', () => {
  it('schedules a ready game for a future time, moves it, and cancels it back to DRAFT', async () => {
    const { game } = await createReadyGame();
    const past = await act(game.id, 'schedule', {
      publishAt: new Date(clock.now().getTime() - 1000).toISOString(),
    });
    expect(past.statusCode).toBe(400);
    expect(errorOf(past)).toMatchObject({ code: 'VALIDATION_ERROR' });

    const at = new Date(clock.now().getTime() + 60 * MINUTE).toISOString();
    const scheduled = await acted(game.id, 'schedule', { publishAt: at });
    expect(scheduled).toMatchObject({ status: 'SCHEDULED', scheduledPublishAt: at });

    const later = new Date(clock.now().getTime() + 120 * MINUTE).toISOString();
    expect((await acted(game.id, 'schedule', { publishAt: later })).scheduledPublishAt).toBe(later);

    const cancelled = await acted(game.id, 'cancel-schedule');
    expect(cancelled).toMatchObject({ status: 'DRAFT', scheduledPublishAt: null });
    expect(errorOf(await act(game.id, 'cancel-schedule')).message).toBe(
      'This game is not scheduled.',
    );
    const [entry] = await auditsOf(game.id, 'games.scheduled');
    expect(entry?.details).toMatchObject({
      after: { status: 'SCHEDULED', scheduledPublishAt: at },
    });
  });

  it('refuses to schedule a game that is not ready, or already published', async () => {
    const { game } = await createReadyGame();
    await database.client.game.update({ where: { id: game.id }, data: { licenseInfo: '' } });
    const publishAt = new Date(clock.now().getTime() + 10 * MINUTE).toISOString();
    const notReady = await act(game.id, 'schedule', { publishAt });
    expect(notReady.statusCode).toBe(422);
    expect(errorOf(notReady).details).toEqual({ isReady: false, missing: ['licenseInfo'] });

    const { game: live } = await createReadyGame();
    await acted(live.id, 'publish');
    expect(errorOf(await act(live.id, 'schedule', { publishAt })).message).toBe(
      'A published game cannot be scheduled. Hide it first.',
    );
  });

  it('publishes at the scheduled time, and sends a game that is no longer ready back to DRAFT', async () => {
    const { game: ready, build, category, tag } = await createReadyGame();
    const { game: broken } = await createReadyGame();
    const { game: disabled } = await createReadyGame();
    const publishAt = new Date(clock.now().getTime() + 10 * MINUTE);
    for (const { id } of [ready, broken, disabled]) {
      await acted(id, 'schedule', { publishAt: publishAt.toISOString() });
    }
    await database.client.game.update({ where: { id: broken.id }, data: { shortDescription: '' } });
    await acted(disabled.id, 'disable', { reason: 'Reported broken' });

    clock.advance(9 * MINUTE);
    const early = await scheduledRun();
    for (const { id } of [ready, broken, disabled]) {
      expect([...early.published, ...early.skipped]).not.toContain(id);
    }
    expect((await gameRow(ready.id)).status).toBe('SCHEDULED');

    clock.advance(1 * MINUTE);
    const due = await scheduledRun();
    expect(due.published).toContain(ready.id);
    expect(due.skipped).toEqual(expect.arrayContaining([broken.id, disabled.id]));

    const published = await gameRow(ready.id);
    expect(published).toMatchObject({ status: 'PUBLISHED', scheduledPublishAt: null });
    expect(published.publishedAt?.toISOString()).toBe(publishAt.toISOString());
    expect(await counts(category.id, tag.id)).toEqual([1, 1]);
    expect((await originCheck(ready.gameKey, build.id)).statusCode).toBe(204);
    const [publishEntry] = await auditsOf(ready.id, 'games.published');
    expect(publishEntry).toMatchObject({
      adminUserId: null,
      summary: 'Published game Car Racing as scheduled',
      details: { scheduled: true, before: { status: 'SCHEDULED' }, after: { status: 'PUBLISHED' } },
    });

    expect(await gameRow(broken.id)).toMatchObject({ status: 'DRAFT', scheduledPublishAt: null });
    const [skipEntry] = await auditsOf(broken.id, 'games.schedule_cancelled');
    expect(skipEntry).toMatchObject({
      adminUserId: null,
      summary: 'The scheduled publish of game Car Racing was skipped: it is not ready',
      details: { scheduled: true, isDisabled: false, missing: ['shortDescription'] },
    });
    const [disabledEntry] = await auditsOf(disabled.id, 'games.schedule_cancelled');
    expect(disabledEntry).toMatchObject({
      summary: 'The scheduled publish of game Car Racing was skipped: it is disabled',
      details: { isDisabled: true, missing: [] },
    });
    expect((await gameRow(disabled.id)).status).toBe('DRAFT');

    const again = await scheduledRun();
    expect([...again.published, ...again.skipped]).not.toContain(ready.id);
    expect(await auditsOf(ready.id, 'games.published')).toHaveLength(1);
  });

  it('publishes a game once when two runs overlap', async () => {
    const { game } = await createReadyGame();
    await acted(game.id, 'schedule', {
      publishAt: new Date(clock.now().getTime() + MINUTE).toISOString(),
    });
    clock.advance(2 * MINUTE);

    const runs = await Promise.all([scheduledRun(), scheduledRun()]);

    const publishedBy = runs.filter((run) => run.published.includes(game.id));
    expect(publishedBy).toHaveLength(1);
    expect(runs.some((run) => run.skipped.includes(game.id))).toBe(false);
    expect(await auditsOf(game.id, 'games.published')).toHaveLength(1);
    expect((await gameRow(game.id)).status).toBe('PUBLISHED');
  });

  it('answers only a caller with the internal secret, and is not in the OpenAPI document', async () => {
    expect((await runScheduled(null)).statusCode).toBe(403);
    expect((await runScheduled('wrong-secret-0123456789abcdef0123')).statusCode).toBe(403);
    expect(Object.keys(testApp.app.swagger().paths ?? {})).not.toContain(
      '/internal/publish-scheduled',
    );
  });
});

describe('emergency disable', () => {
  it('stops serving the game at once, queues the CDN purge, and blocks publishing until enabled', async () => {
    const { game, build } = await createReadyGame();
    await acted(game.id, 'publish');
    // The allowed answer is now cached for 10 seconds.
    expect((await originCheck(game.gameKey, build.id)).statusCode).toBe(204);
    const queuedBefore = testApp.jobs.length;

    const disabled = await acted(game.id, 'disable', { reason: 'Shows broken ads' });

    expect(disabled).toMatchObject({ isDisabled: true, status: 'PUBLISHED' });
    expect((await originCheck(game.gameKey, build.id)).statusCode).toBe(403);
    expect(testApp.jobs.slice(queuedBefore)).toEqual([
      { name: 'disable-game-origin', payload: { gameId: game.id }, replaceFinished: true },
    ]);
    const [entry] = await auditsOf(game.id, 'games.disabled');
    expect(entry).toMatchObject({
      adminUserId: admin.adminUserId,
      summary: 'Disabled game Car Racing',
      details: {
        reason: 'Shows broken ads',
        before: { isDisabled: false },
        after: { isDisabled: true },
      },
    });
    expect(errorOf(await act(game.id, 'disable', { reason: 'Again' })).message).toBe(
      'This game is already disabled.',
    );

    await acted(game.id, 'unpublish');
    const refused = await act(game.id, 'publish');
    expect(refused.statusCode).toBe(409);
    expect(errorOf(refused).message).toBe('This game is disabled. Enable it before publishing it.');

    const enabled = await acted(game.id, 'enable', { reason: 'Ads fixed' });
    expect(enabled.isDisabled).toBe(false);
    expect(testApp.jobs.slice(queuedBefore)).toHaveLength(1);
    expect(errorOf(await act(game.id, 'enable', { reason: 'Again' })).message).toBe(
      'This game is not disabled.',
    );
    await acted(game.id, 'publish');
    expect((await originCheck(game.gameKey, build.id)).statusCode).toBe(204);
    expect((await auditsOf(game.id)).map((item) => item.action)).toEqual([
      'games.published',
      'games.disabled',
      'games.unpublished',
      'games.enabled',
      'games.published',
    ]);
  });

  it('needs a reason, and still disables when the purge job cannot be queued', async () => {
    const { game } = await createReadyGame();
    expect((await act(game.id, 'disable', {})).statusCode).toBe(400);
    expect((await act(game.id, 'disable', { reason: '  ' })).statusCode).toBe(400);

    const failing = await buildTestApp({
      database: database.client,
      redis,
      environment: STORAGE_ENV,
      jobs: {
        enqueue: () => Promise.reject(new Error('Redis is down')),
        close: () => Promise.resolve(),
      },
    });
    try {
      const response = await failing.app.inject({
        method: 'POST',
        url: `/v1/admin/games/${game.id}/disable`,
        cookies: admin.cookies,
        headers: admin.writeHeaders,
        payload: { reason: 'Broken' },
      });
      expect(response.statusCode, response.body).toBe(200);
      expect((await gameRow(game.id)).isDisabled).toBe(true);
      expect(
        failing.logLines.some((line) => line.msg === 'disable-game-origin could not be queued'),
      ).toBe(true);
    } finally {
      await failing.close();
    }
  });
});

describe('other changes clear the cached game-origin answer', () => {
  it('delete and restore', async () => {
    const { game, build } = await createReadyGame();
    await acted(game.id, 'publish');
    expect((await originCheck(game.gameKey, build.id)).statusCode).toBe(204);

    const removed = await testApp.app.inject({
      method: 'DELETE',
      url: `/v1/admin/games/${game.id}`,
      cookies: admin.cookies,
      headers: admin.writeHeaders,
    });
    expect(removed.statusCode).toBe(204);
    expect((await originCheck(game.gameKey, build.id)).statusCode).toBe(403);

    await acted(game.id, 'restore');
    expect((await originCheck(game.gameKey, build.id)).statusCode).toBe(204);
  });

  it('a runtime configuration change', async () => {
    const { game, build } = await createReadyGame();
    await acted(game.id, 'publish');
    const before = await originCheck(game.gameKey, build.id);
    expect(before.headers['x-zappyo-cross-origin-isolation']).toBeUndefined();

    const current = await testApp.app.inject({
      method: 'GET',
      url: `/v1/admin/games/${game.id}/runtime-config`,
      cookies: admin.cookies,
    });
    const config = dataOf(RuntimeConfigSchema).parse(current.json()).data;
    const saved = await testApp.app.inject({
      method: 'PUT',
      url: `/v1/admin/games/${game.id}/runtime-config`,
      cookies: admin.cookies,
      headers: admin.writeHeaders,
      payload: { ...config, isCrossOriginIsolated: true },
    });
    expect(saved.statusCode, saved.body).toBe(200);

    const after = await originCheck(game.gameKey, build.id);
    expect(after.headers['x-zappyo-cross-origin-isolation']).toBe('on');
  });
});
