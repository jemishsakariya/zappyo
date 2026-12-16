/**
 * P2-BE-19: the preview URL and the proxy's two checks against a real database and Redis. The checks are
 * called with exactly the headers the proxy sends (infrastructure/proxy/README.md); the browser proof
 * through the real proxy is tests/e2e/scenarios/05-admin-previews-the-game.spec.ts.
 */
import { randomBytes } from 'node:crypto';

import {
  dataOf,
  ErrorBodySchema,
  GAME_CHECK_RESPONSE_HEADERS,
  PreviewTokenSchema,
  SUPER_ADMIN_ROLE_KEY,
  type BuildStatus,
} from '@zappyo/validation';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { createManualClock } from '#src/common/time/clock.js';
import {
  GAME_ORIGIN_CACHE_SECONDS,
  gameOriginCacheName,
} from '#src/modules/game-builds/origin-check.service.js';
import {
  buildTestApp,
  TEST_ADMIN_ORIGIN,
  TEST_INTERNAL_SECRET,
  TEST_WEB_ORIGIN,
  type TestApp,
} from '#test/helpers/build-test-app.js';
import { loginAsAdmin, type SignedInAdmin } from '#test/helpers/login-as-admin.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';

const database = useTestDatabase();
const redis = useTestRedis();
const STORAGE_ENV = inject('storageEnv');
/** The proxy sends the host without its port. */
const DOMAIN = (STORAGE_ENV.GAME_DOMAIN ?? '').replace(/:\d+$/, '');

const UNKNOWN_ID = '0190f0f0-0000-7000-8000-00000000000a';
const PreviewBody = dataOf(PreviewTokenSchema);
const { contentSecurityPolicy, permissionsPolicy, crossOriginIsolation, previewPrefix } =
  GAME_CHECK_RESPONSE_HEADERS;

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
  return randomBytes(6).toString('hex');
}

type GameData = Parameters<typeof database.client.game.update>[0]['data'];

async function createGame(data: GameData = {}) {
  const game = await database.client.game.create({
    data: {
      gameKey: `g${unique()}`,
      slug: `game-${unique()}`,
      title: 'Origin checks',
      integrationMethod: 'ZIP_UPLOAD',
    },
  });
  return database.client.game.update({ where: { id: game.id }, data });
}

async function createBuild(
  gameId: string,
  status: BuildStatus = 'READY',
  versionNumber = 1,
  data: Parameters<typeof database.client.gameBuild.update>[0]['data'] = {},
) {
  const build = await database.client.gameBuild.create({
    data: {
      gameId,
      versionNumber,
      status,
      storagePrefix: 'games/unused/',
      entryPoint: status === 'READY' ? 'Build/index.html' : null,
      uploadedByAdminId: admin.adminUserId,
    },
  });
  return database.client.gameBuild.update({ where: { id: build.id }, data });
}

/** The game fields a test changes on a published game. */
interface GameState {
  status?: 'DRAFT' | 'IN_REVIEW' | 'SCHEDULED' | 'HIDDEN' | 'ARCHIVED';
  scheduledPublishAt?: Date;
  isDisabled?: boolean;
  deletedAt?: Date;
}

/** A published game whose active build is ready, as activation (P2-BE-20) will leave it. */
async function createPublishedGame(data: GameState = {}) {
  const game = await createGame();
  const build = await createBuild(game.id);
  const published = await database.client.game.update({
    where: { id: game.id },
    data: { status: 'PUBLISHED', activeBuildId: build.id, publishedAt: new Date(), ...data },
  });
  return { game: published, build };
}

async function requestPreview(gameId: string, buildId: string, actor = admin, app = testApp) {
  return app.app.inject({
    method: 'POST',
    url: `/v1/admin/games/${gameId}/builds/${buildId}/preview-token`,
    cookies: actor.cookies,
    headers: actor.writeHeaders,
  });
}

/** The token, build id and file path of a preview URL, read the way the proxy reads them. */
function partsOf(url: string) {
  const parsed = new URL(url);
  const [, token = '', buildId = '', ...path] = parsed.pathname.split('/');
  return { host: parsed.hostname, token, buildId, filePath: path.join('/') };
}

async function previewUrlFor(gameId: string, buildId: string, app = testApp) {
  const response = await requestPreview(gameId, buildId, admin, app);
  expect(response.statusCode, response.body).toBe(200);
  return PreviewBody.parse(response.json()).data;
}

interface CheckFacts {
  host: string;
  gameKey: string;
  buildId: string;
  filePath?: string;
  token?: string;
  secret?: string | null;
}

async function check(
  path: 'game-origin-check' | 'preview-check',
  {
    host,
    gameKey,
    buildId,
    filePath = 'index.html',
    token,
    secret = TEST_INTERNAL_SECRET,
  }: CheckFacts,
  app = testApp,
) {
  return app.app.inject({
    method: 'GET',
    url: `/internal/${path}`,
    headers: {
      ...(secret === null ? {} : { 'x-internal-secret': secret }),
      'x-zappyo-host': host,
      'x-zappyo-game-key': gameKey,
      'x-zappyo-build-id': buildId,
      'x-zappyo-file-path': filePath,
      ...(token === undefined ? {} : { 'x-zappyo-preview-token': token }),
    },
  });
}

/** The preview check for the URL the API issued, optionally with one fact changed. */
async function checkPreviewUrl(
  gameKey: string,
  url: string,
  change: Partial<CheckFacts> = {},
  app = testApp,
) {
  const parts = partsOf(url);
  return check('preview-check', { gameKey, ...parts, ...change }, app);
}

function expectRefused(response: { statusCode: number; body: string; json: () => unknown }): void {
  expect(response.statusCode, response.body).toBe(403);
  expect(ErrorBodySchema.parse(response.json()).error.code).toBe('FORBIDDEN');
}

function directivesOf(policy: unknown): Map<string, string[]> {
  return new Map(
    String(policy)
      .split('; ')
      .map((part) => {
        const [name = '', ...sources] = part.split(' ');
        return [name, sources];
      }),
  );
}

describe('POST …/builds/{buildId}/preview-token', () => {
  it('returns a preview URL on the preview host with the token first, valid for 15 minutes', async () => {
    const game = await createGame();
    const build = await createBuild(game.id);
    const before = Date.now();

    const preview = await previewUrlFor(game.id, build.id);

    const parts = partsOf(preview.url);
    expect(parts.host).toBe(`preview-${game.gameKey}.${DOMAIN}`);
    expect(parts.token).toMatch(/^[A-Za-z0-9_~.-]{16,1024}$/);
    expect(parts.buildId).toBe(build.id);
    expect(parts.filePath).toBe('Build/index.html');
    expect(preview.url.startsWith(`${STORAGE_ENV.GAME_DOMAIN_PROTOCOL ?? ''}://`)).toBe(true);
    const lifetime = Date.parse(preview.expiresAt) - before;
    expect(lifetime).toBeGreaterThan(899_000);
    expect(lifetime).toBeLessThanOrEqual(901_000);

    const allowed = await checkPreviewUrl(game.gameKey, preview.url);
    expect(allowed.statusCode, allowed.body).toBe(204);
  });

  it('records each issued preview in the audit log, without the token', async () => {
    const game = await createGame();
    const build = await createBuild(game.id);

    const first = await previewUrlFor(game.id, build.id);
    await previewUrlFor(game.id, build.id);

    const entries = await database.client.auditLog.findMany({
      where: { action: 'game_builds.preview_issued', entityId: build.id },
    });
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({
      adminUserId: admin.adminUserId,
      entityType: 'game_build',
      summary: 'Opened a private preview of version 1',
      details: { gameId: game.id, versionNumber: 1 },
    });
    expect(JSON.stringify(entries)).not.toContain(partsOf(first.url).token);
  });

  it('refuses a build that is not ready or whose files were deleted', async () => {
    const game = await createGame();
    for (const [index, status] of (
      ['UPLOADING', 'QUEUED', 'SCANNING', 'PROCESSING', 'FAILED', 'REJECTED'] as const
    ).entries()) {
      // A build that failed late can already have an entry point; only READY may be previewed.
      const build = await createBuild(game.id, status, index + 1, { entryPoint: 'index.html' });
      const response = await requestPreview(game.id, build.id);
      expect(response.statusCode, status).toBe(409);
      expect(ErrorBodySchema.parse(response.json()).error).toMatchObject({
        code: 'INVALID_STATE_TRANSITION',
        message: 'Only a ready build can be previewed.',
      });
    }
    const deleted = await createBuild(game.id, 'READY', 10, { filesDeletedAt: new Date() });
    const response = await requestPreview(game.id, deleted.id);
    expect(response.statusCode).toBe(409);
    expect(ErrorBodySchema.parse(response.json()).error.message).toMatch(/deleted/);
  });

  it('answers 404 for an unknown game or build, a build of another game and a game in the bin', async () => {
    const game = await createGame();
    const other = await createGame();
    const otherBuild = await createBuild(other.id);
    const binned = await createGame({ deletedAt: new Date() });
    const binnedBuild = await createBuild(binned.id);

    for (const [gameId, buildId] of [
      [UNKNOWN_ID, otherBuild.id],
      [game.id, UNKNOWN_ID],
      [game.id, otherBuild.id],
      [binned.id, binnedBuild.id],
    ] as const) {
      const response = await requestPreview(gameId, buildId);
      expect(response.statusCode).toBe(404);
      expect(ErrorBodySchema.parse(response.json()).error.code).toBe('NOT_FOUND');
    }
  });

  it('needs games.preview', async () => {
    const game = await createGame();
    const build = await createBuild(game.id);
    const viewer = await loginAsAdmin(database.client, { permissions: ['games.view'] });
    const previewer = await loginAsAdmin(database.client, { permissions: ['games.preview'] });

    expect((await requestPreview(game.id, build.id, viewer)).statusCode).toBe(403);
    expect((await requestPreview(game.id, build.id, previewer)).statusCode).toBe(200);
  });
});

describe('GET /internal/preview-check', () => {
  it('allows a valid token with the headers for the admin frame, uncached', async () => {
    const game = await createGame();
    const build = await createBuild(game.id);
    const { url } = await previewUrlFor(game.id, build.id);

    for (const filePath of ['Build/index.html', 'Build/game.wasm', 'StreamingAssets/a b.txt']) {
      const response = await checkPreviewUrl(game.gameKey, url, { filePath });
      expect(response.statusCode, response.body).toBe(204);
      expect(response.headers['cache-control']).toBe('no-store');
      expect(directivesOf(response.headers[contentSecurityPolicy]).get('frame-ancestors')).toEqual([
        TEST_ADMIN_ORIGIN,
      ]);
      expect(String(response.headers[permissionsPolicy])).toContain('fullscreen=(self)');
      expect(response.headers[crossOriginIsolation]).toBeUndefined();
      // The proxy serves the preview from the folder the check names (P6-BE-09).
      expect(response.headers[previewPrefix]).toBe(`games/${game.gameKey}/builds/${build.id}`);
    }
  });

  it('refuses an expired token', async () => {
    const clock = createManualClock(new Date());
    const timedApp = await buildTestApp({
      database: database.client,
      redis,
      environment: STORAGE_ENV,
      clock,
    });
    try {
      const game = await createGame();
      const build = await createBuild(game.id);
      const { url } = await previewUrlFor(game.id, build.id, timedApp);

      clock.advance(899_000);
      expect((await checkPreviewUrl(game.gameKey, url, {}, timedApp)).statusCode).toBe(204);
      clock.advance(1_000);
      expectRefused(await checkPreviewUrl(game.gameKey, url, {}, timedApp));
    } finally {
      await timedApp.close();
    }
  });

  it('refuses a token for another build or another game', async () => {
    const game = await createGame();
    const first = await createBuild(game.id, 'READY', 1);
    const second = await createBuild(game.id, 'READY', 2);
    const other = await createGame();
    const { url } = await previewUrlFor(game.id, first.id);

    expectRefused(await checkPreviewUrl(game.gameKey, url, { buildId: second.id }));
    expectRefused(
      await checkPreviewUrl(game.gameKey, url, {
        gameKey: other.gameKey,
        host: `preview-${other.gameKey}.${DOMAIN}`,
      }),
    );
  });

  it('refuses the token on any host but its own preview host', async () => {
    const game = await createGame();
    const build = await createBuild(game.id);
    const { url } = await previewUrlFor(game.id, build.id);

    for (const host of [
      `${game.gameKey}.${DOMAIN}`,
      `preview-${game.gameKey}.example.com`,
      `preview-${game.gameKey}.${DOMAIN}.example.com`,
      `x.preview-${game.gameKey}.${DOMAIN}`,
      DOMAIN,
    ]) {
      expectRefused(await checkPreviewUrl(game.gameKey, url, { host }));
    }
    const upperCase = await checkPreviewUrl(game.gameKey, url, {
      host: `PREVIEW-${game.gameKey.toUpperCase()}.${DOMAIN}`,
    });
    expect(upperCase.statusCode).toBe(204);
  });

  it('refuses a token in the wrong place, a changed token and a missing one', async () => {
    const game = await createGame();
    const build = await createBuild(game.id);
    const { url } = await previewUrlFor(game.id, build.id);
    const { token } = partsOf(url);
    const [payload = '', signature = ''] = token.split('.');

    // The proxy reads the token from the first segment only; anything else there is not a token.
    expectRefused(await checkPreviewUrl(game.gameKey, url, { token: build.id }));
    expectRefused(await checkPreviewUrl(game.gameKey, url, { buildId: token }));
    expectRefused(
      await checkPreviewUrl(game.gameKey, url, { token: `${payload}.${signature.slice(1)}A` }),
    );
    expectRefused(await checkPreviewUrl(game.gameKey, url, { token: `${payload}.` }));
    expectRefused(await checkPreviewUrl(game.gameKey, url, { token: '' }));
    const { token: _token, ...withoutToken } = partsOf(url);
    expectRefused(await check('preview-check', { gameKey: game.gameKey, ...withoutToken }));
  });

  it('refuses once the build is no longer ready, its files are deleted or its game is in the bin', async () => {
    const game = await createGame();
    const build = await createBuild(game.id);
    const { url } = await previewUrlFor(game.id, build.id);

    await database.client.gameBuild.update({
      where: { id: build.id },
      data: { filesDeletedAt: new Date() },
    });
    expectRefused(await checkPreviewUrl(game.gameKey, url));

    await database.client.gameBuild.update({
      where: { id: build.id },
      data: { filesDeletedAt: null, status: 'FAILED' },
    });
    expectRefused(await checkPreviewUrl(game.gameKey, url));

    await database.client.gameBuild.update({ where: { id: build.id }, data: { status: 'READY' } });
    expect((await checkPreviewUrl(game.gameKey, url)).statusCode).toBe(204);
    await database.client.game.update({ where: { id: game.id }, data: { deletedAt: new Date() } });
    expectRefused(await checkPreviewUrl(game.gameKey, url));
  });

  it('refuses the token of an admin who was deactivated or deleted', async () => {
    const game = await createGame();
    const build = await createBuild(game.id);
    const previewer = await loginAsAdmin(database.client, { permissions: ['games.preview'] });
    const response = await requestPreview(game.id, build.id, previewer);
    const { url } = PreviewBody.parse(response.json()).data;
    expect((await checkPreviewUrl(game.gameKey, url)).statusCode).toBe(204);

    await database.client.adminUser.update({
      where: { id: previewer.adminUserId },
      data: { isActive: false },
    });
    expectRefused(await checkPreviewUrl(game.gameKey, url));

    await database.client.adminUser.update({
      where: { id: previewer.adminUserId },
      data: { isActive: true, deletedAt: new Date() },
    });
    expectRefused(await checkPreviewUrl(game.gameKey, url));
  });

  it('still lets an admin preview a disabled game', async () => {
    const game = await createGame({ isDisabled: true });
    const build = await createBuild(game.id);
    const { url } = await previewUrlFor(game.id, build.id);
    expect((await checkPreviewUrl(game.gameKey, url)).statusCode).toBe(204);
  });

  it('uses the runtime configuration at once, isolation included', async () => {
    const game = await createGame();
    const build = await createBuild(game.id);
    const { url } = await previewUrlFor(game.id, build.id);
    await database.client.gameRuntimeConfig.create({
      data: {
        gameId: game.id,
        isCrossOriginIsolated: true,
        networkAllowlist: ['api.example.com'],
        iframePermissions: ['MICROPHONE'],
      },
    });

    const response = await checkPreviewUrl(game.gameKey, url);
    expect(response.statusCode).toBe(204);
    expect(response.headers[crossOriginIsolation]).toBe('on');
    expect(directivesOf(response.headers[contentSecurityPolicy]).get('connect-src')).toContain(
      'wss://api.example.com',
    );
    expect(String(response.headers[permissionsPolicy])).toContain('microphone=(self)');
  });
});

describe('GET /internal/game-origin-check', () => {
  it("allows the active build of a published game with the headers for the website's frame", async () => {
    const { game, build } = await createPublishedGame();

    const response = await check('game-origin-check', {
      host: `${game.gameKey}.${DOMAIN}`,
      gameKey: game.gameKey,
      buildId: build.id,
      filePath: 'Build/index.html',
    });

    expect(response.statusCode, response.body).toBe(204);
    const directives = directivesOf(response.headers[contentSecurityPolicy]);
    expect(directives.get('frame-ancestors')).toEqual([TEST_WEB_ORIGIN]);
    expect(directives.get('connect-src')).toEqual(["'self'", 'data:', 'blob:']);
    expect(String(response.headers[permissionsPolicy])).toContain('camera=()');
    expect(response.headers[crossOriginIsolation]).toBeUndefined();
    // The public game host builds its keys itself; only a preview names a folder.
    expect(response.headers[previewPrefix]).toBeUndefined();
  });

  it('never serves a draft build on the published host, even with a valid preview token around', async () => {
    const { game } = await createPublishedGame();
    const draft = await createBuild(game.id, 'READY', 2);
    const { url } = await previewUrlFor(game.id, draft.id);

    const response = await check('game-origin-check', {
      host: `${game.gameKey}.${DOMAIN}`,
      gameKey: game.gameKey,
      buildId: draft.id,
    });
    expectRefused(response);
    // The draft opens only on the preview host, with its token.
    expect((await checkPreviewUrl(game.gameKey, url)).statusCode).toBe(204);
  });

  it('refuses a game that is not published, disabled, in the bin or unknown', async () => {
    const cases: GameState[] = [
      { status: 'DRAFT' },
      { status: 'IN_REVIEW' },
      { status: 'SCHEDULED', scheduledPublishAt: new Date(Date.now() + 3_600_000) },
      { status: 'HIDDEN' },
      { status: 'ARCHIVED' },
      { isDisabled: true },
      { deletedAt: new Date() },
    ];
    for (const change of cases) {
      const { game, build } = await createPublishedGame(change);
      const response = await check('game-origin-check', {
        host: `${game.gameKey}.${DOMAIN}`,
        gameKey: game.gameKey,
        buildId: build.id,
      });
      expect(response.statusCode, JSON.stringify(change)).toBe(403);
    }
    expectRefused(
      await check('game-origin-check', {
        host: `nosuchgame.${DOMAIN}`,
        gameKey: 'nosuchgame',
        buildId: UNKNOWN_ID,
      }),
    );
  });

  it('refuses an active build that is not ready or whose files were deleted', async () => {
    for (const data of [{ status: 'FAILED' as const }, { filesDeletedAt: new Date() }]) {
      const { game, build } = await createPublishedGame();
      await database.client.gameBuild.update({ where: { id: build.id }, data });
      expectRefused(
        await check('game-origin-check', {
          host: `${game.gameKey}.${DOMAIN}`,
          gameKey: game.gameKey,
          buildId: build.id,
        }),
      );
    }
  });

  it("refuses another game's host and the preview host", async () => {
    const { game, build } = await createPublishedGame();
    for (const host of [
      `preview-${game.gameKey}.${DOMAIN}`,
      `other1234.${DOMAIN}`,
      `${game.gameKey}.example.com`,
    ]) {
      expectRefused(
        await check('game-origin-check', { host, gameKey: game.gameKey, buildId: build.id }),
      );
    }
  });

  it('sends the isolation header only when the option is on', async () => {
    const { game, build } = await createPublishedGame();
    await database.client.gameRuntimeConfig.create({
      data: { gameId: game.id, isCrossOriginIsolated: true },
    });
    const response = await check('game-origin-check', {
      host: `${game.gameKey}.${DOMAIN}`,
      gameKey: game.gameKey,
      buildId: build.id,
    });
    expect(response.statusCode).toBe(204);
    expect(response.headers[crossOriginIsolation]).toBe('on');
  });

  it('serves the strictest headers when the stored configuration cannot be read', async () => {
    const { game, build } = await createPublishedGame();
    await database.client.gameRuntimeConfig.create({
      data: {
        gameId: game.id,
        networkAllowlist: ['api.example.com'],
        extraHeaders: { imageSources: 'not a list' },
      },
    });
    const response = await check('game-origin-check', {
      host: `${game.gameKey}.${DOMAIN}`,
      gameKey: game.gameKey,
      buildId: build.id,
    });
    expect(response.statusCode).toBe(204);
    expect(directivesOf(response.headers[contentSecurityPolicy]).get('connect-src')).toEqual([
      "'self'",
      'data:',
      'blob:',
    ]);
  });

  it('reuses its answer for a few seconds, until the cache entry is removed', async () => {
    const { game, build } = await createPublishedGame();
    const facts = { host: `${game.gameKey}.${DOMAIN}`, gameKey: game.gameKey, buildId: build.id };
    expect((await check('game-origin-check', facts)).statusCode).toBe(204);

    await database.client.game.update({ where: { id: game.id }, data: { isDisabled: true } });
    expect((await check('game-origin-check', facts)).statusCode).toBe(204);

    const cacheKey = redis.keys.key('cache', gameOriginCacheName(game.gameKey));
    const ttl = await redis.client.ttl(cacheKey);
    expect(ttl).toBeGreaterThan(0);
    expect(ttl).toBeLessThanOrEqual(GAME_ORIGIN_CACHE_SECONDS);
    expect(GAME_ORIGIN_CACHE_SECONDS).toBe(10);
    await redis.client.del(cacheKey);
    expectRefused(await check('game-origin-check', facts));
  });
});

describe('the internal secret', () => {
  it('is needed by both checks, before anything else', async () => {
    const { game, build } = await createPublishedGame();
    const { url } = await previewUrlFor(game.id, build.id);
    const published = {
      host: `${game.gameKey}.${DOMAIN}`,
      gameKey: game.gameKey,
      buildId: build.id,
    };
    const wrongSameLength = TEST_INTERNAL_SECRET.replace(/.$/, 'x');

    for (const secret of [null, '', wrongSameLength, `${TEST_INTERNAL_SECRET}x`]) {
      expectRefused(await check('game-origin-check', { ...published, secret }));
      expectRefused(await checkPreviewUrl(game.gameKey, url, { secret }));
    }
    expect((await check('game-origin-check', published)).statusCode).toBe(204);
    expect((await checkPreviewUrl(game.gameKey, url)).statusCode).toBe(204);
  });

  it('refuses malformed facts with 403, never 400, so the proxy does not fail closed with 503', async () => {
    const { game, build } = await createPublishedGame();
    for (const change of [
      { gameKey: 'NOT-A-KEY' },
      { buildId: 'not-an-id' },
      { filePath: '' },
      { host: '' },
    ]) {
      expectRefused(
        await check('game-origin-check', {
          host: `${game.gameKey}.${DOMAIN}`,
          gameKey: game.gameKey,
          buildId: build.id,
          ...change,
        }),
      );
    }
  });

  it('keeps the checks out of the API document, which lists the preview route', () => {
    const paths = Object.keys(testApp.app.swagger().paths ?? {});
    expect(paths.filter((path) => path.startsWith('/internal/'))).toEqual([]);
    expect(paths).toContain('/v1/admin/games/{gameId}/builds/{buildId}/preview-token');
  });
});
