/**
 * P2-BE-27: `GET /v1/games/{slug}` against a real database — only a published game with something to play
 * is public, the answer matches the contract, and activating another build changes it at once.
 */
import { randomBytes } from 'node:crypto';

import {
  dataOf,
  ErrorBodySchema,
  PublicGameSchema,
  SUPER_ADMIN_ROLE_KEY,
  type GameStatus,
  type IntegrationMethod,
} from '@zappyo/validation';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { buildTestApp, type TestApp } from '#test/helpers/build-test-app.js';
import { loginAsAdmin, type SignedInAdmin } from '#test/helpers/login-as-admin.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';

const database = useTestDatabase();
const redis = useTestRedis();
const STORAGE_ENV = inject('storageEnv');
const GameBody = dataOf(PublicGameSchema);

let testApp: TestApp;
let admin: SignedInAdmin;

beforeAll(async () => {
  testApp = await buildTestApp({ database: database.client, redis, environment: STORAGE_ENV });
  admin = await loginAsAdmin(database.client, { roleKeys: [SUPER_ADMIN_ROLE_KEY] });
});

afterAll(async () => {
  await testApp.close();
});

function unique(): string {
  return randomBytes(5).toString('hex');
}

function getGame(slug: string) {
  return testApp.app.inject({ method: 'GET', url: `/v1/games/${slug}` });
}

async function createIcon(gameId: string, status: 'READY' | 'FAILED' = 'READY') {
  const asset = await database.client.mediaAsset.create({
    data: {
      kind: 'IMAGE',
      status,
      storagePrefix: `media/${unique()}/`,
      originalFileName: 'icon.png',
      mimeType: 'image/png',
      sizeBytes: 100n,
      checksumSha256: '0'.repeat(64),
      variants: [
        { format: 'webp', width: 256, height: 256, sizeBytes: 50, key: 'media/icon.webp' },
      ],
    },
  });
  await database.client.gameMedia.create({
    data: { gameId, mediaAssetId: asset.id, role: 'ICON' },
  });
}

async function createBuild(gameId: string, versionNumber: number, filesDeletedAt?: Date) {
  return database.client.gameBuild.create({
    data: {
      gameId,
      versionNumber,
      status: 'READY',
      storagePrefix: 'games/unused/',
      entryPoint: 'index.html',
      detectedGameType: 'PHASER',
      uploadedByAdminId: admin.adminUserId,
      ...(filesDeletedAt === undefined ? {} : { filesDeletedAt }),
    },
  });
}

interface GameOptions {
  status?: GameStatus;
  method?: IntegrationMethod;
  isDisabled?: boolean;
  deletedAt?: Date;
  filesDeletedAt?: Date;
}

/** A game with a category, an icon, a runtime configuration and (hosted) an active build. */
async function createGame(options: GameOptions = {}) {
  const method = options.method ?? 'ZIP_UPLOAD';
  const category = await database.client.category.create({
    data: { slug: `category-${unique()}`, name: 'Racing' },
  });
  const game = await database.client.game.create({
    data: {
      gameKey: `g${unique()}`,
      slug: `game-${unique()}`,
      title: 'Car Racing',
      shortDescription: 'Race cars.',
      integrationMethod: method,
      gameType: method === 'EXTERNAL_URL' ? 'EXTERNAL_IFRAME' : 'PHASER',
      status: 'DRAFT',
      primaryCategoryId: category.id,
      supportedDevices: ['DESKTOP', 'PHONE'],
      isDisabled: options.isDisabled ?? false,
      ...(method === 'EXTERNAL_URL'
        ? { externalUrl: 'https://games.example.com/car-racing', externalCheckStatus: 'VALID' }
        : {}),
      ...(options.deletedAt === undefined ? {} : { deletedAt: options.deletedAt }),
    },
  });
  await createIcon(game.id);
  await database.client.gameRuntimeConfig.create({
    data: {
      gameId: game.id,
      aspectRatio: '4:3',
      sdkCapabilities: ['LIFECYCLE'],
      runtimeParameters: { level: '2' },
    },
  });
  const build =
    method === 'EXTERNAL_URL' ? null : await createBuild(game.id, 1, options.filesDeletedAt);
  // Created as a draft first: a published game must have something to play (a database check).
  const status = options.status ?? 'PUBLISHED';
  await database.client.game.update({
    where: { id: game.id },
    data: {
      status,
      ...(build === null ? {} : { activeBuildId: build.id }),
      ...(status === 'PUBLISHED' ? { publishedAt: new Date() } : {}),
      ...(status === 'SCHEDULED' ? { scheduledPublishAt: new Date(Date.now() + 3_600_000) } : {}),
    },
  });
  return { game, category, build };
}

describe('GET /v1/games/{slug}', () => {
  it('gives a published hosted game with what the player needs, cached for a minute', async () => {
    const { game, category, build } = await createGame();

    const response = await getGame(game.slug);

    expect(response.statusCode, response.body).toBe(200);
    expect(response.headers['cache-control']).toBe('public, max-age=60');
    const body = GameBody.parse(response.json()).data;
    expect(body).toMatchObject({
      slug: game.slug,
      title: 'Car Racing',
      shortDescription: 'Race cars.',
      artworkUrl: null,
      primaryCategory: { slug: category.slug, name: 'Racing' },
      play: {
        gameKey: game.gameKey,
        engine: 'PHASER',
        integrationMethod: 'ZIP_UPLOAD',
        buildId: build?.id,
        entryPoint: 'index.html',
        aspectRatio: '4:3',
        capabilities: ['LIFECYCLE'],
        runtimeParameters: { level: '2' },
        supportedDevices: ['DESKTOP', 'PHONE'],
      },
    });
    expect(body.iconUrl).toMatch(/\/media\/icon\.webp$/);
  });

  it('gives a published external game its address', async () => {
    const { game } = await createGame({ method: 'EXTERNAL_URL' });

    const response = await getGame(game.slug);

    expect(response.statusCode, response.body).toBe(200);
    expect(GameBody.parse(response.json()).data.play).toMatchObject({
      integrationMethod: 'EXTERNAL_URL',
      engine: 'EXTERNAL_IFRAME',
      externalUrl: 'https://games.example.com/car-racing',
    });
  });

  it.each<[string, GameOptions]>([
    ['a draft', { status: 'DRAFT' }],
    ['a game in review', { status: 'IN_REVIEW' }],
    ['a scheduled game', { status: 'SCHEDULED' }],
    ['a hidden game', { status: 'HIDDEN' }],
    ['an archived game', { status: 'ARCHIVED' }],
    ['a game in the bin', { deletedAt: new Date() }],
    ['a disabled game', { isDisabled: true }],
    ['a game whose active build files were deleted', { filesDeletedAt: new Date() }],
  ])('answers 404 for %s, without caching', async (_name, options) => {
    const { game } = await createGame(options);

    const response = await getGame(game.slug);

    expect(response.statusCode, response.body).toBe(404);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(ErrorBodySchema.parse(response.json()).error.code).toBe('NOT_FOUND');
  });

  it('shows only images that are ready', async () => {
    const { game } = await createGame();
    await database.client.gameMedia.deleteMany({ where: { gameId: game.id } });
    await createIcon(game.id, 'FAILED');

    const response = await getGame(game.slug);

    expect(GameBody.parse(response.json()).data.iconUrl).toBeNull();
  });

  it('answers 404 for an unknown slug and 400 for a value that is not a slug', async () => {
    expect((await getGame(`game-${unique()}`)).statusCode).toBe(404);
    const invalid = await getGame('Car%20Racing');
    expect(invalid.statusCode).toBe(400);
    expect(ErrorBodySchema.parse(invalid.json()).error.code).toBe('VALIDATION_ERROR');
  });

  it('follows the active build at once', async () => {
    const { game } = await createGame();
    const second = await createBuild(game.id, 2);

    const activation = await testApp.app.inject({
      method: 'POST',
      url: `/v1/admin/games/${game.id}/builds/${second.id}/activate`,
      cookies: admin.cookies,
      headers: admin.writeHeaders,
    });
    expect(activation.statusCode, activation.body).toBe(200);

    const response = await getGame(game.slug);
    expect(GameBody.parse(response.json()).data.play).toMatchObject({ buildId: second.id });
  });
});
