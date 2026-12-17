/**
 * The public game routes against a real database. P2-BE-27: `GET /v1/games/{slug}` — only a published game
 * with something to play is public, the answer matches the contract, and activating another build changes
 * it at once. P3-BE-02: the full page, the list with its filters, orders and pages, related games and
 * `…/play`, the same rule of what is public everywhere, and no query per listed game. P3-FE-10: the lookup of
 * a browser's games by slug.
 */
import { randomBytes } from 'node:crypto';

import { createQueryCountingClient, type QueryCountingClient } from '@zappyo/database/testing';
import {
  dataOf,
  defaultRuntimeConfigOf,
  ErrorBodySchema,
  GamePlaySchema,
  listOf,
  PLAYER_DEFAULTS,
  PublicGameSchema,
  PublicGameSummarySchema,
  SUPER_ADMIN_ROLE_KEY,
  type GameStatus,
  type IntegrationMethod,
  type SupportedDevice,
} from '@zappyo/validation';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { z } from 'zod';

import { NO_CACHE } from '../../common/cache/cache.js';
import { systemClock } from '../../common/time/clock.js';
import { createPublicGamesRepository } from './games.public-repository.js';
import { createPublicGamesService } from './games.public-service.js';
import { buildTestApp, type TestApp } from '#test/helpers/build-test-app.js';
import { loginAsAdmin, type SignedInAdmin } from '#test/helpers/login-as-admin.js';
import { WEB_ORIGIN_HEADER } from '#test/helpers/player-requests.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';
import { UNUSED_FAQS, UNUSED_SEO } from '#test/helpers/unused-seo.js';

const database = useTestDatabase();
const redis = useTestRedis();
const STORAGE_ENV = inject('storageEnv');
const GameBody = dataOf(PublicGameSchema);
const ListBody = listOf(PublicGameSummarySchema);
const RelatedBody = z.object({ data: z.array(PublicGameSummarySchema) });
const PlayBody = dataOf(GamePlaySchema);
const DAY_MS = 86_400_000;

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

function get(url: string) {
  return testApp.app.inject({ method: 'GET', url });
}

/** The slugs a list answer gives, in order. */
async function listedSlugs(url: string): Promise<string[]> {
  const response = await get(url);
  expect(response.statusCode, response.body).toBe(200);
  return ListBody.parse(response.json()).data.map((game) => game.slug);
}

async function createImage(
  gameId: string,
  role: 'ICON' | 'THUMBNAIL' | 'SCREENSHOT',
  { status = 'READY', sortOrder = 0 }: { status?: 'READY' | 'FAILED'; sortOrder?: number } = {},
) {
  const name = role.toLowerCase();
  const asset = await database.client.mediaAsset.create({
    data: {
      kind: 'IMAGE',
      status,
      storagePrefix: `media/${unique()}/`,
      originalFileName: `${name}.png`,
      mimeType: 'image/png',
      sizeBytes: 100n,
      checksumSha256: '0'.repeat(64),
      altText: `The ${name}`,
      variants: [
        { format: 'webp', width: 320, height: 180, sizeBytes: 50, key: `media/${name}.webp` },
      ],
    },
  });
  await database.client.gameMedia.create({
    data: { gameId, mediaAssetId: asset.id, role, sortOrder },
  });
}

async function createIcon(gameId: string, status: 'READY' | 'FAILED' = 'READY') {
  await createImage(gameId, 'ICON', { status });
}

async function createCategory(change: { isVisible?: boolean; colorHue?: number } = {}) {
  return database.client.category.create({
    data: { slug: `category-${unique()}`, name: `Category ${unique()}`, ...change },
  });
}

async function createTag(change: { isVisible?: boolean } = {}) {
  return database.client.tag.create({
    data: { slug: `tag-${unique()}`, name: `Tag ${unique()}`, ...change },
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
  /** The primary category; a new "Racing" category when not given. */
  categoryId?: string;
  /** More categories, besides the primary one. */
  otherCategoryIds?: readonly string[];
  tagIds?: readonly string[];
  supportedDevices?: SupportedDevice[];
  isDesktopOnly?: boolean;
  publishedAt?: Date;
  sortOrder?: number;
  likesCount?: bigint;
}

/** A game with a category, an icon, a runtime configuration and (hosted) an active build. */
async function createGame(options: GameOptions = {}) {
  const method = options.method ?? 'ZIP_UPLOAD';
  const category =
    options.categoryId === undefined
      ? await database.client.category.create({
          data: { slug: `category-${unique()}`, name: 'Racing' },
        })
      : await database.client.category.findUniqueOrThrow({ where: { id: options.categoryId } });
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
      supportedDevices: options.supportedDevices ?? ['DESKTOP', 'PHONE'],
      isDisabled: options.isDisabled ?? false,
      sortOrder: options.sortOrder ?? 0,
      likesCount: options.likesCount ?? 0n,
      ...(method === 'EXTERNAL_URL'
        ? { externalUrl: 'https://games.example.com/car-racing', externalCheckStatus: 'VALID' }
        : {}),
      ...(options.deletedAt === undefined ? {} : { deletedAt: options.deletedAt }),
    },
  });
  await database.client.gameCategory.createMany({
    data: [category.id, ...(options.otherCategoryIds ?? [])].map((categoryId) => ({
      gameId: game.id,
      categoryId,
    })),
  });
  await database.client.gameTag.createMany({
    data: (options.tagIds ?? []).map((tagId) => ({ gameId: game.id, tagId })),
  });
  await createIcon(game.id);
  await database.client.gameRuntimeConfig.create({
    data: {
      gameId: game.id,
      aspectRatio: '4:3',
      sdkCapabilities: ['LIFECYCLE'],
      runtimeParameters: { level: '2' },
      isDesktopOnly: options.isDesktopOnly ?? false,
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
      ...(status === 'PUBLISHED' ? { publishedAt: options.publishedAt ?? new Date() } : {}),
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

/** Every way a game can be not public, for the list and the related games. */
const NOT_PUBLIC: Array<[string, GameOptions]> = [
  ['a draft', { status: 'DRAFT' }],
  ['a game in review', { status: 'IN_REVIEW' }],
  ['a scheduled game', { status: 'SCHEDULED' }],
  ['a hidden game', { status: 'HIDDEN' }],
  ['an archived game', { status: 'ARCHIVED' }],
  ['a game in the bin', { deletedAt: new Date() }],
  ['a disabled game', { isDisabled: true }],
  ['a game whose active build files were deleted', { filesDeletedAt: new Date() }],
];

describe('GET /v1/games/{slug}, the full page (P3-BE-02)', () => {
  it('gives the content, the visible categories and tags, the screenshots and the badge', async () => {
    const primary = await createCategory({ colorHue: 25 });
    const other = await createCategory();
    const hidden = await createCategory({ isVisible: false });
    const tag = await createTag();
    const hiddenTag = await createTag({ isVisible: false });
    const { game } = await createGame({
      categoryId: primary.id,
      otherCategoryIds: [other.id, hidden.id],
      tagIds: [tag.id, hiddenTag.id],
    });
    await database.client.game.update({
      where: { id: game.id },
      data: {
        longDescriptionHtml: '<p>Race the clock.</p>',
        controls: [{ key: 'Arrow keys', action: 'Steer' }],
        developerName: 'Zappyo Studio',
        releasedAt: new Date('2026-11-20T00:00:00.000Z'),
      },
    });
    await createImage(game.id, 'SCREENSHOT', { sortOrder: 1 });
    await createImage(game.id, 'SCREENSHOT', { status: 'FAILED', sortOrder: 0 });

    const response = await getGame(game.slug);

    expect(response.statusCode, response.body).toBe(200);
    const body = GameBody.parse(response.json()).data;
    expect(body).toMatchObject({
      primaryCategory: { slug: primary.slug, colorHue: 25 },
      categories: [
        { slug: primary.slug, name: primary.name, colorHue: 25 },
        { slug: other.slug, name: other.name, colorHue: null },
      ],
      tags: [{ slug: tag.slug, name: tag.name }],
      longDescriptionHtml: '<p>Race the clock.</p>',
      controls: [{ key: 'Arrow keys', action: 'Steer' }],
      screenshots: [{ width: 320, height: 180, altText: 'The screenshot' }],
      developerName: 'Zappyo Studio',
      releasedAt: '2026-11-20',
      badge: 'NEW',
      playsCount: 0,
    });
    expect(body.screenshots[0]?.url).toMatch(/\/media\/screenshot\.webp$/);
  });

  it('gives no badge to a game published more than two weeks ago', async () => {
    const { game } = await createGame({ publishedAt: new Date(Date.now() - 15 * DAY_MS) });
    expect(GameBody.parse((await getGame(game.slug)).json()).data.badge).toBeNull();
  });
});

describe('GET /v1/games', () => {
  it('lists only public games, cached for a minute', async () => {
    const category = await createCategory();
    const { game: shown } = await createGame({ categoryId: category.id });
    for (const [, options] of NOT_PUBLIC) {
      await createGame({ ...options, categoryId: category.id });
    }

    const response = await get(`/v1/games?category=${category.slug}`);

    expect(response.statusCode, response.body).toBe(200);
    expect(response.headers['cache-control']).toBe('public, max-age=60');
    const body = ListBody.parse(response.json());
    expect(body.data.map((game) => game.slug)).toEqual([shown.slug]);
    expect(body.meta).toEqual({ page: 1, pageSize: 24, total: 1, totalPages: 1 });
    expect(body.data[0]).toMatchObject({
      title: 'Car Racing',
      primaryCategory: { slug: category.slug },
      badge: 'NEW',
      playsCount: 0,
      supportedDevices: ['DESKTOP', 'PHONE'],
    });
  });

  it('filters by any of the categories, not only the primary one, and not by a hidden one', async () => {
    const category = await createCategory();
    const { game: primary } = await createGame({ categoryId: category.id });
    const { game: secondary } = await createGame({ otherCategoryIds: [category.id] });
    await createGame();

    const slugs = await listedSlugs(`/v1/games?category=${category.slug}&sort=new`);
    expect(slugs).toEqual([secondary.slug, primary.slug]);

    const hidden = await createCategory({ isVisible: false });
    await createGame({ categoryId: hidden.id });
    expect(await listedSlugs(`/v1/games?category=${hidden.slug}`)).toEqual([]);
    expect(await listedSlugs(`/v1/games?category=category-${unique()}`)).toEqual([]);
  });

  it('filters by tag, and not by a hidden one', async () => {
    const tag = await createTag();
    const hiddenTag = await createTag({ isVisible: false });
    const { game: tagged } = await createGame({ tagIds: [tag.id, hiddenTag.id] });
    await createGame();

    expect(await listedSlugs(`/v1/games?tag=${tag.slug}`)).toEqual([tagged.slug]);
    expect(await listedSlugs(`/v1/games?tag=${hiddenTag.slug}`)).toEqual([]);
  });

  it('filters by device; a desktop-only game runs on a desktop alone', async () => {
    const category = await createCategory();
    const { game: everywhere } = await createGame({
      categoryId: category.id,
      supportedDevices: ['DESKTOP', 'TABLET', 'PHONE'],
    });
    const { game: desktop } = await createGame({
      categoryId: category.id,
      supportedDevices: ['DESKTOP'],
    });
    const { game: desktopOnly } = await createGame({
      categoryId: category.id,
      supportedDevices: ['DESKTOP', 'PHONE'],
      isDesktopOnly: true,
    });
    const base = `/v1/games?category=${category.slug}&sort=new`;

    expect(await listedSlugs(`${base}&device=PHONE`)).toEqual([everywhere.slug]);
    expect(await listedSlugs(`${base}&device=TABLET`)).toEqual([everywhere.slug]);
    expect(await listedSlugs(`${base}&device=DESKTOP`)).toEqual([
      desktopOnly.slug,
      desktop.slug,
      everywhere.slug,
    ]);
  });

  it('puts the games in each public order', async () => {
    const category = await createCategory();
    const now = Date.now();
    const { game: oldPlaced } = await createGame({
      categoryId: category.id,
      sortOrder: 0,
      publishedAt: new Date(now - 30 * DAY_MS),
    });
    const { game: newest } = await createGame({
      categoryId: category.id,
      sortOrder: 5,
      publishedAt: new Date(now - DAY_MS),
    });
    const { game: liked } = await createGame({
      categoryId: category.id,
      sortOrder: 5,
      publishedAt: new Date(now - 10 * DAY_MS),
      likesCount: 3n,
    });
    const base = `/v1/games?category=${category.slug}`;

    expect(await listedSlugs(`${base}&sort=new`)).toEqual([
      newest.slug,
      liked.slug,
      oldPlaced.slug,
    ]);
    const popular = [oldPlaced.slug, newest.slug, liked.slug];
    expect(await listedSlugs(base)).toEqual(popular);
    expect(await listedSlugs(`${base}&sort=popular`)).toEqual(popular);
    expect(await listedSlugs(`${base}&sort=trending`)).toEqual(popular);
    expect(await listedSlugs(`${base}&sort=rated`)).toEqual([
      liked.slug,
      oldPlaced.slug,
      newest.slug,
    ]);
  });

  it('follows the stored trending and popularity scores (P7-BE-06), the manual order breaking ties', async () => {
    const category = await createCategory();
    const now = Date.now();
    const { game: placedFirst } = await createGame({ categoryId: category.id, sortOrder: 0 });
    const { game: trending } = await createGame({ categoryId: category.id, sortOrder: 5 });
    const { game: popular } = await createGame({
      categoryId: category.id,
      sortOrder: 5,
      publishedAt: new Date(now - 30 * DAY_MS),
    });
    await database.client.game.update({
      where: { id: trending.id },
      data: { trendingScore: 9, popularityScore: 1, hasHotBadge: true },
    });
    await database.client.game.update({
      where: { id: popular.id },
      data: { trendingScore: 2, popularityScore: 50, hasTopBadge: true },
    });
    const base = `/v1/games?category=${category.slug}`;

    expect(await listedSlugs(`${base}&sort=trending`)).toEqual([
      trending.slug,
      popular.slug,
      placedFirst.slug,
    ]);
    expect(await listedSlugs(`${base}&sort=popular`)).toEqual([
      popular.slug,
      trending.slug,
      placedFirst.slug,
    ]);
    const cards = ListBody.parse((await get(`${base}&sort=popular`)).json()).data;
    expect(cards.map((card) => card.badge)).toEqual(['TOP', 'HOT', 'NEW']);
  });

  it('pages through a list with the right meta', async () => {
    const category = await createCategory();
    const now = Date.now();
    const slugs: string[] = [];
    for (let index = 0; index < 3; index += 1) {
      const { game } = await createGame({
        categoryId: category.id,
        publishedAt: new Date(now - index * DAY_MS),
      });
      slugs.push(game.slug);
    }
    const base = `/v1/games?category=${category.slug}&sort=new&pageSize=2`;

    const first = ListBody.parse((await get(`${base}&page=1`)).json());
    expect(first.data.map((game) => game.slug)).toEqual(slugs.slice(0, 2));
    expect(first.meta).toEqual({ page: 1, pageSize: 2, total: 3, totalPages: 2 });
    const second = ListBody.parse((await get(`${base}&page=2`)).json());
    expect(second.data.map((game) => game.slug)).toEqual(slugs.slice(2));
    const beyond = ListBody.parse((await get(`${base}&page=3`)).json());
    expect(beyond).toEqual({ data: [], meta: { page: 3, pageSize: 2, total: 3, totalPages: 2 } });
  });

  it.each([
    ['an unknown order', 'sort=-publishedAt'],
    ['an unknown device', 'device=WATCH'],
    ['a category that is not a slug', 'category=Racing%20Games'],
    ['a page size over the maximum', 'pageSize=101'],
    ['page 0', 'page=0'],
  ])('answers 400 for %s, without caching', async (_name, query) => {
    const response = await get(`/v1/games?${query}`);
    expect(response.statusCode, response.body).toBe(400);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(ErrorBodySchema.parse(response.json()).error.code).toBe('VALIDATION_ERROR');
  });
});

describe('GET /v1/games/{slug}/related', () => {
  it('ranks the same primary category and shared tags first, and leaves out the rest', async () => {
    const category = await createCategory();
    const [red, blue, hiddenTag] = await Promise.all([
      createTag(),
      createTag(),
      createTag({ isVisible: false }),
    ]);
    const { game: source } = await createGame({
      categoryId: category.id,
      tagIds: [red.id, blue.id, hiddenTag.id],
    });
    const { game: best } = await createGame({ categoryId: category.id, tagIds: [red.id, blue.id] });
    const { game: sameCategory } = await createGame({ categoryId: category.id });
    const { game: twoTags } = await createGame({ tagIds: [red.id, blue.id] });
    const { game: oneTag } = await createGame({ tagIds: [blue.id] });
    await createGame({ tagIds: [hiddenTag.id] });
    await createGame();
    for (const [, options] of NOT_PUBLIC) {
      await createGame({ ...options, categoryId: category.id, tagIds: [red.id] });
    }

    const response = await get(`/v1/games/${source.slug}/related`);

    expect(response.statusCode, response.body).toBe(200);
    expect(response.headers['cache-control']).toBe('public, max-age=60');
    const slugs = RelatedBody.parse(response.json()).data.map((game) => game.slug);
    // Scores: category and two tags 3, two tags 2, then one point each, newest first (Popular order).
    expect(slugs).toEqual([best.slug, twoTags.slug, oneTag.slug, sameCategory.slug]);

    const limited = await get(`/v1/games/${source.slug}/related?limit=1`);
    expect(RelatedBody.parse(limited.json()).data.map((game) => game.slug)).toEqual([best.slug]);
    expect((await get(`/v1/games/${source.slug}/related?limit=25`)).statusCode).toBe(400);
  });

  it('gives an empty list when nothing is related', async () => {
    const { game } = await createGame();
    const response = await get(`/v1/games/${game.slug}/related`);
    expect(RelatedBody.parse(response.json()).data).toEqual([]);
  });

  it.each(NOT_PUBLIC)('answers 404 for %s', async (_name, options) => {
    const { game } = await createGame(options);
    const response = await get(`/v1/games/${game.slug}/related`);
    expect(response.statusCode, response.body).toBe(404);
  });
});

describe('POST /v1/games/lookup', () => {
  function lookup(payload: Record<string, unknown>) {
    return testApp.app.inject({
      method: 'POST',
      url: '/v1/games/lookup',
      payload,
      headers: WEB_ORIGIN_HEADER,
    });
  }

  it('gives the public games among the slugs, in the order given, each once, never cached', async () => {
    const [first, second] = await Promise.all([createGame(), createGame()]);
    const hidden: string[] = [];
    for (const [, options] of NOT_PUBLIC) {
      hidden.push((await createGame(options)).game.slug);
    }

    const response = await lookup({
      slugs: [
        second.game.slug,
        `no-such-game-${unique()}`,
        ...hidden,
        first.game.slug,
        second.game.slug,
      ],
    });

    expect(response.statusCode, response.body).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    const slugs = RelatedBody.parse(response.json()).data.map((game) => game.slug);
    expect(slugs).toEqual([second.game.slug, first.game.slug]);
  });

  it('refuses an empty list, more than 500 slugs, a bad slug or another field', async () => {
    const tooMany = Array.from({ length: 501 }, (_, index) => `game-${String(index)}`);
    for (const payload of [
      { slugs: [] },
      { slugs: tooMany },
      { slugs: ['Not A Slug'] },
      { slugs: ['a-game'], extra: true },
      {},
    ]) {
      const response = await lookup(payload);
      expect(response.statusCode, JSON.stringify(payload).slice(0, 60)).toBe(400);
      expect(ErrorBodySchema.safeParse(response.json()).success).toBe(true);
    }
    expect((await lookup({ slugs: tooMany.slice(0, 500) })).statusCode).toBe(200);
  });

  it('is refused from another site (the CSRF origin rule of every POST)', async () => {
    const response = await testApp.app.inject({
      method: 'POST',
      url: '/v1/games/lookup',
      payload: { slugs: ['a-game'] },
      headers: { origin: 'https://evil.example' },
    });
    expect(response.statusCode).toBe(403);
  });
});

describe('GET /v1/games/{slug}/play', () => {
  it('gives the active build, cached for 30 seconds, and follows a new activation', async () => {
    const { game, build } = await createGame();

    const response = await get(`/v1/games/${game.slug}/play`);

    expect(response.statusCode, response.body).toBe(200);
    expect(response.headers['cache-control']).toBe('public, max-age=30');
    expect(PlayBody.parse(response.json()).data).toMatchObject({
      integrationMethod: 'ZIP_UPLOAD',
      buildId: build?.id,
      entryPoint: 'index.html',
    });

    const second = await createBuild(game.id, 2);
    const activation = await testApp.app.inject({
      method: 'POST',
      url: `/v1/admin/games/${game.id}/builds/${second.id}/activate`,
      cookies: admin.cookies,
      headers: admin.writeHeaders,
    });
    expect(activation.statusCode, activation.body).toBe(200);
    const after = await get(`/v1/games/${game.slug}/play`);
    expect(PlayBody.parse(after.json()).data).toMatchObject({ buildId: second.id });
  });

  it('gives an external game its address', async () => {
    const { game } = await createGame({ method: 'EXTERNAL_URL' });
    const response = await get(`/v1/games/${game.slug}/play`);
    expect(PlayBody.parse(response.json()).data).toMatchObject({
      integrationMethod: 'EXTERNAL_URL',
      externalUrl: 'https://games.example.com/car-racing',
    });
  });

  it.each(NOT_PUBLIC)('answers 404 for %s, without caching', async (_name, options) => {
    const { game } = await createGame(options);
    const response = await get(`/v1/games/${game.slug}/play`);
    expect(response.statusCode, response.body).toBe(404);
    expect(response.headers['cache-control']).toBe('no-store');
  });
});

describe('the number of queries', () => {
  let counting: QueryCountingClient;

  beforeAll(() => {
    counting = createQueryCountingClient(database.url);
  });

  afterAll(async () => {
    await counting.client.$disconnect();
  });

  function service() {
    return createPublicGamesService({
      database: counting.client,
      publicUrls: { media: (key) => `https://assets.example.com/${key}` },
      clock: systemClock,
      repository: createPublicGamesRepository(),
      cache: NO_CACHE,
      readRatingMinimum: () => Promise.resolve(10),
      readRuntimeDefaults: () => Promise.resolve(defaultRuntimeConfigOf(PLAYER_DEFAULTS)),
      seo: UNUSED_SEO,
      faqs: UNUSED_FAQS,
    });
  }

  it('does not grow with the size of a list, the related games or a lookup', async () => {
    const category = await createCategory();
    const tag = await createTag();
    for (let index = 0; index < 6; index += 1) {
      const { game } = await createGame({ categoryId: category.id, tagIds: [tag.id] });
      await createImage(game.id, 'THUMBNAIL');
    }
    const source = (await createGame({ categoryId: category.id, tagIds: [tag.id] })).game;
    const games = service();

    async function queriesFor(read: () => Promise<unknown>): Promise<number> {
      counting.reset();
      await read();
      return counting.count();
    }
    const query = { category: category.slug, sort: 'popular' as const, page: 1 };
    const one = await queriesFor(async () => games.list({ ...query, pageSize: 1 }));
    const six = await queriesFor(async () => games.list({ ...query, pageSize: 6 }));
    expect(one).toBeGreaterThan(0);
    expect(six).toBe(one);

    const relatedOne = await queriesFor(async () => games.listRelated(source.slug, 1));
    const relatedSix = await queriesFor(async () => games.listRelated(source.slug, 6));
    expect(relatedSix).toBe(relatedOne);

    const slugs = (await games.list({ ...query, pageSize: 6 })).data.map((game) => game.slug);
    const lookupOne = await queriesFor(async () => games.lookup(slugs.slice(0, 1)));
    const lookupSix = await queriesFor(async () => games.lookup(slugs));
    expect(lookupSix).toBe(lookupOne);
  });
});
