/**
 * P2-PL-03: the local proxy serves game hosts, preview hosts and media from Garage with the right
 * headers, and asks the API before it serves a game page or a preview (BE-0007, decision 0021).
 * Needs `docker compose up -d --wait` and `pnpm storage:bootstrap`. It starts its own proxy container and a
 * stub check service, so it does not need the API or the developer's proxy on port 8080.
 */
import { randomBytes, randomUUID } from 'node:crypto';

import { createStorage, parseStorageConfig, storageKeys } from '@zappyo/storage';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import {
  GAME_PAGE_CSP,
  GAME_PAGE_PERMISSIONS,
  startCheckService,
  type CheckService,
} from './support/check-service.js';
import { requestHost, type ProxyResponse } from './support/http.js';
import { startProxyContainer, type ProxyContainer } from './support/proxy-container.js';

const env = inject('proxyTestEnv');
const storage = createStorage(parseStorageConfig(env));
const secret = env.API_INTERNAL_SECRET ?? 'proxy-test-internal-secret-0123456789';

/** Fresh game keys and build ids for this run, so runs never see each other's files. */
const gameKeyOf = (label: string): string => `${label}${randomBytes(6).toString('hex')}`;
const GAME = gameKeyOf('pt');
const OTHER_GAME = gameKeyOf('po');
const DISABLED_GAME = gameKeyOf('pd');
const BROKEN_GAME = gameKeyOf('pb');
const ISOLATED_GAME = gameKeyOf('pi');
const BUILD = randomUUID();
const OTHER_BUILD = randomUUID();
const MEDIA_ASSET = randomUUID();
const MEDIA_DATE = new Date('2026-12-06T00:00:00Z');

const VALID_TOKEN = `valid-${randomBytes(12).toString('hex')}`;
/** A developer submission's private preview (P6-BE-09): its own key, its build under `submissions/`. */
const SUBMISSION = randomUUID();
const SUBMISSION_BUILD = randomUUID();
const SUBMISSION_UPLOAD = randomUUID();
const PREVIEW_KEY = gameKeyOf('ps');
const SUBMISSION_FOLDER = `submissions/${SUBMISSION}/builds/${SUBMISSION_BUILD}`;
const SUBMISSION_TOKEN = `submission-${randomBytes(12).toString('hex')}`;
const NO_PREFIX_TOKEN = `no-prefix-${randomBytes(12).toString('hex')}`;
const OTHER_GAME_PREFIX_TOKEN = `other-prefix-${randomBytes(12).toString('hex')}`;
const OTHER_BUILD_PREFIX_TOKEN = `other-build-prefix-${randomBytes(12).toString('hex')}`;
const ESCAPING_PREFIX_TOKEN = `escaping-${randomBytes(12).toString('hex')}`;
const EXPIRED_TOKEN = `expired-${randomBytes(12).toString('hex')}`;
const OTHER_BUILD_TOKEN = `other-${randomBytes(12).toString('hex')}`;

const GAME_JS = 'console.log("proxy test");\n';
const PAGE = '<!doctype html><title>Proxy test</title><script src="js/game.js"></script>\n';
const BROTLI_BYTES = Buffer.from([0x1b, 0x03, 0x00, 0xf8, 0xa5, 0x40, 0x42]);
const IMMUTABLE = 'public, max-age=31536000, immutable';

let checks: CheckService;
let proxy: ProxyContainer;

const gameHost = (gameKey: string): string => `${gameKey}.games.localhost:8080`;
const previewHost = (gameKey: string): string => `preview-${gameKey}.games.localhost:8080`;

function get(
  host: string,
  path: string,
  headers: Record<string, string> = {},
): Promise<ProxyResponse> {
  return requestHost(proxy.origin, host, path, { headers });
}

async function putGameFile(
  gameKey: string,
  path: string,
  body: string | Buffer,
  headers: Parameters<typeof storage.putObject>[3],
): Promise<void> {
  await storage.putObject('games', storageKeys.buildFile(gameKey, BUILD, path), body, headers);
}

beforeAll(async () => {
  for (const gameKey of [GAME, DISABLED_GAME, BROKEN_GAME]) {
    await putGameFile(gameKey, 'index.html', PAGE, {
      contentType: 'text/html; charset=utf-8',
      cacheControl: 'public, max-age=60',
    });
  }
  await putGameFile(GAME, 'js/game.js', GAME_JS, {
    contentType: 'text/javascript',
    cacheControl: IMMUTABLE,
  });
  await putGameFile(GAME, 'Build/game.wasm.br', BROTLI_BYTES, {
    contentType: 'application/wasm',
    contentEncoding: 'br',
    cacheControl: `${IMMUTABLE}, no-transform`,
  });
  await putGameFile(GAME, 'assets/level 1.json', '{"level":1}', {
    contentType: 'application/json',
    cacheControl: IMMUTABLE,
  });
  await putGameFile(ISOLATED_GAME, 'index.html', PAGE, {
    contentType: 'text/html; charset=utf-8',
    cacheControl: 'public, max-age=60',
    metadata: { isolation: 'on' },
  });
  await putGameFile(ISOLATED_GAME, 'Build/game.js', GAME_JS, {
    contentType: 'text/javascript',
    cacheControl: IMMUTABLE,
    metadata: { isolation: 'on' },
  });
  await storage.putObject(
    'games',
    storageKeys.submissionBuildFile(SUBMISSION, SUBMISSION_BUILD, 'index.html'),
    PAGE,
    { contentType: 'text/html; charset=utf-8', cacheControl: 'public, max-age=60' },
  );
  await storage.putObject(
    'games',
    storageKeys.submissionBuildFile(SUBMISSION, SUBMISSION_BUILD, 'js/game.js'),
    GAME_JS,
    { contentType: 'text/javascript', cacheControl: IMMUTABLE },
  );
  // A submission's quarantined upload and image copy: never served by any host.
  await storage.putObject('quarantine', storageKeys.uploadArchive(SUBMISSION_UPLOAD), 'zip', {
    contentType: 'application/zip',
  });
  await storage.putObject(
    'quarantine',
    storageKeys.submissionImagePreview(SUBMISSION, SUBMISSION_UPLOAD),
    'webp',
    { contentType: 'image/webp' },
  );
  // A manifest lives in the games bucket too, but outside any game's folder: it must never be reachable.
  await storage.putObject('games', storageKeys.buildManifest(BUILD), '{}', {
    contentType: 'application/json',
  });
  for (const variant of ['w640', 'original']) {
    await storage.putObject(
      'media',
      storageKeys.mediaVariant(MEDIA_ASSET, MEDIA_DATE, variant, 'png'),
      Buffer.from('png bytes'),
      { contentType: 'image/png', cacheControl: IMMUTABLE },
    );
  }

  checks = await startCheckService({
    secret,
    disabledGames: new Set([DISABLED_GAME]),
    brokenGames: new Set([BROKEN_GAME]),
    isolatedGames: new Set([ISOLATED_GAME]),
    previewTokens: new Map([
      [VALID_TOKEN, { gameKey: GAME, buildId: BUILD }],
      [EXPIRED_TOKEN, { gameKey: GAME, buildId: BUILD, expired: true }],
      [OTHER_BUILD_TOKEN, { gameKey: GAME, buildId: OTHER_BUILD }],
      [
        SUBMISSION_TOKEN,
        { gameKey: PREVIEW_KEY, buildId: SUBMISSION_BUILD, prefix: SUBMISSION_FOLDER },
      ],
      [NO_PREFIX_TOKEN, { gameKey: GAME, buildId: BUILD, prefix: null }],
      [
        OTHER_GAME_PREFIX_TOKEN,
        { gameKey: OTHER_GAME, buildId: BUILD, prefix: `games/${GAME}/builds/${BUILD}` },
      ],
      [
        OTHER_BUILD_PREFIX_TOKEN,
        {
          gameKey: PREVIEW_KEY,
          buildId: BUILD,
          prefix: `submissions/${SUBMISSION}/builds/${SUBMISSION_BUILD}`,
        },
      ],
      [
        ESCAPING_PREFIX_TOKEN,
        {
          gameKey: PREVIEW_KEY,
          buildId: SUBMISSION_BUILD,
          prefix: `submissions/../games/${GAME}/builds/${SUBMISSION_BUILD}`,
        },
      ],
    ]),
  });
  proxy = await startProxyContainer({
    checkServicePort: checks.port,
    environment: {
      API_INTERNAL_SECRET: secret,
      STORAGE_BUCKET_GAMES: parseStorageConfig(env).buckets.games,
      STORAGE_BUCKET_MEDIA: parseStorageConfig(env).buckets.media,
    },
  });
});

afterAll(async () => {
  proxy?.stop();
  await checks?.close();
  for (const gameKey of [GAME, DISABLED_GAME, BROKEN_GAME, ISOLATED_GAME]) {
    await storage.deletePrefix('games', `games/${gameKey}/`);
  }
  await storage.deleteObject('games', storageKeys.buildManifest(BUILD));
  await storage.deletePrefix('games', storageKeys.submissionPrefix(SUBMISSION));
  await storage.deletePrefix('quarantine', storageKeys.submissionPrefix(SUBMISSION));
  await storage.deletePrefix('quarantine', storageKeys.uploadPrefix(SUBMISSION_UPLOAD));
  for (const variant of ['w640', 'original']) {
    await storage.deleteObject(
      'media',
      storageKeys.mediaVariant(MEDIA_ASSET, MEDIA_DATE, variant, 'png'),
    );
  }
  storage.close();
});

describe('game hosts', () => {
  it('maps {gameKey}.<GAME_DOMAIN>/{buildId}/<path> to the game folder, with the stored headers', async () => {
    const response = await get(gameHost(GAME), `/${BUILD}/js/game.js`);
    expect(response.status).toBe(200);
    expect(response.body.toString()).toBe(GAME_JS);
    expect(response.headers['content-type']).toBe('text/javascript');
    expect(response.headers['cache-control']).toBe(IMMUTABLE);
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['x-robots-tag']).toBe('noindex');
    // Nothing from storage leaks out.
    expect(Object.keys(response.headers).filter((name) => name.startsWith('x-amz-'))).toEqual([]);
    // Only pages go through the API; other files never call it.
    expect(checks.calls).toEqual([]);
  });

  it('passes pre-compressed files through untouched, with Content-Encoding and application/wasm', async () => {
    const response = await get(gameHost(GAME), `/${BUILD}/Build/game.wasm.br`, {
      'accept-encoding': 'gzip, br',
    });
    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toBe('application/wasm');
    expect(response.headers['content-encoding']).toBe('br');
    expect(response.headers['cache-control']).toContain('no-transform');
    expect(response.body.equals(BROTLI_BYTES)).toBe(true);
  });

  it('serves a percent-encoded file name and answers range requests', async () => {
    const whole = await get(gameHost(GAME), `/${BUILD}/assets/level%201.json`);
    expect(whole.status).toBe(200);
    expect(whole.body.toString()).toBe('{"level":1}');
    const part = await get(gameHost(GAME), `/${BUILD}/assets/level%201.json`, {
      range: 'bytes=0-4',
    });
    expect(part.status).toBe(206);
    expect(part.body.toString()).toBe('{"lev');
  });

  it("builds the key from the host, so one game's host never serves another game's files", async () => {
    expect((await get(gameHost(OTHER_GAME), `/${BUILD}/js/game.js`)).status).toBe(404);
  });

  it('answers 404 for a missing file, a folder, a missing build id and unknown hosts', async () => {
    expect((await get(gameHost(GAME), `/${BUILD}/js/missing.js`)).status).toBe(404);
    expect((await get(gameHost(GAME), `/${BUILD}/js/`)).status).toBe(404);
    expect((await get(gameHost(GAME), `/${BUILD}/`)).status).toBe(404);
    expect((await get(gameHost(GAME), '/js/game.js')).status).toBe(404);
    expect((await get(gameHost(GAME), `/not-a-build/js/game.js`)).status).toBe(404);
    expect((await get(`${GAME}.other-domain.localhost`, `/${BUILD}/js/game.js`)).status).toBe(404);
    expect((await get(`x.${GAME}.games.localhost`, `/${BUILD}/js/game.js`)).status).toBe(404);
  });

  it('refuses paths that try to leave the build folder', async () => {
    for (const path of [
      `/${BUILD}/js/..%2Fjs%2Fgame.js`,
      `/${BUILD}/%2e%2e/${OTHER_BUILD}/js/game.js`,
      `/${BUILD}/js%5cgame.js`,
      `/${BUILD}/./js/game.js`,
      `/${BUILD}/../../manifests/${BUILD}.json`,
    ]) {
      const response = await get(gameHost(GAME), path);
      expect([400, 404], path).toContain(response.status);
    }
  });

  it('allows only GET and HEAD, and never exposes /internal/', async () => {
    const post = await requestHost(proxy.origin, gameHost(GAME), `/${BUILD}/js/game.js`, {
      method: 'POST',
    });
    expect(post.status).toBe(405);
    const head = await requestHost(proxy.origin, gameHost(GAME), `/${BUILD}/js/game.js`, {
      method: 'HEAD',
    });
    expect(head.status).toBe(200);
    expect((await get(gameHost(GAME), '/internal/game-origin-check')).status).toBe(404);
  });
});

describe('game pages (the game-origin check)', () => {
  it('asks the API with the secret, then adds the per-game headers it returns', async () => {
    const before = checks.calls.length;
    const response = await get(gameHost(GAME), `/${BUILD}/index.html`);
    expect(response.status).toBe(200);
    expect(response.body.toString()).toBe(PAGE);
    expect(response.headers['content-security-policy']).toBe(GAME_PAGE_CSP);
    expect(response.headers['permissions-policy']).toBe(GAME_PAGE_PERMISSIONS);
    expect(response.headers['referrer-policy']).toBe('no-referrer');
    expect(response.headers['cross-origin-opener-policy']).toBeUndefined();

    const call = checks.calls[before];
    expect(call?.path).toBe('/internal/game-origin-check');
    expect(call?.headers['x-internal-secret']).toBe(secret);
    expect(call?.headers['x-zappyo-game-key']).toBe(GAME);
    expect(call?.headers['x-zappyo-build-id']).toBe(BUILD);
    expect(call?.headers['x-zappyo-file-path']).toBe('index.html');
    expect(call?.headers.cookie).toBeUndefined();
  });

  it('keeps the answer for a few seconds, so a second page load does not ask again', async () => {
    await get(gameHost(GAME), `/${BUILD}/index.html`);
    const before = checks.calls.length;
    expect((await get(gameHost(GAME), `/${BUILD}/index.html`)).status).toBe(200);
    expect(checks.calls.length).toBe(before);
  });

  it('answers 404 for a game the API refuses (disabled), and 503 when the check fails', async () => {
    expect((await get(gameHost(DISABLED_GAME), `/${BUILD}/index.html`)).status).toBe(404);
    expect((await get(gameHost(BROKEN_GAME), `/${BUILD}/index.html`)).status).toBe(503);
  });

  it('adds the isolation headers for a game with cross-origin isolation', async () => {
    const page = await get(gameHost(ISOLATED_GAME), `/${BUILD}/index.html`);
    expect(page.status).toBe(200);
    expect(page.headers['cross-origin-opener-policy']).toBe('same-origin');
    expect(page.headers['cross-origin-embedder-policy']).toBe('require-corp');
    // The document may be framed by the website's isolated game page, which needs this (FE-0035).
    expect(page.headers['cross-origin-resource-policy']).toBe('cross-origin');
    const script = await get(gameHost(ISOLATED_GAME), `/${BUILD}/Build/game.js`);
    expect(script.headers['cross-origin-resource-policy']).toBe('same-origin');
    expect(script.headers['cross-origin-embedder-policy']).toBe('require-corp');
    // A game without isolation gets none of them.
    const plain = await get(gameHost(GAME), `/${BUILD}/js/game.js`);
    expect(plain.headers['cross-origin-resource-policy']).toBeUndefined();
    expect(plain.headers['cross-origin-embedder-policy']).toBeUndefined();
    const plainPage = await get(gameHost(GAME), `/${BUILD}/index.html`);
    expect(plainPage.headers['cross-origin-resource-policy']).toBeUndefined();
    expect(plainPage.headers['cross-origin-embedder-policy']).toBeUndefined();
  });
});

describe('preview hosts', () => {
  it('answers 403 with no token, or with a token in the wrong place', async () => {
    expect((await get(previewHost(GAME), `/${BUILD}/index.html`)).status).toBe(403);
    expect((await get(previewHost(GAME), `/${BUILD}/${VALID_TOKEN}/index.html`)).status).toBe(403);
  });

  it('answers 403 for an expired token, one for another build, and a made-up one', async () => {
    expect((await get(previewHost(GAME), `/${EXPIRED_TOKEN}/${BUILD}/index.html`)).status).toBe(
      403,
    );
    expect((await get(previewHost(GAME), `/${OTHER_BUILD_TOKEN}/${BUILD}/index.html`)).status).toBe(
      403,
    );
    expect(
      (await get(previewHost(GAME), `/made-up-token-0123456789/${BUILD}/index.html`)).status,
    ).toBe(403);
    // A valid token for this game does not open another game's preview host.
    expect((await get(previewHost(OTHER_GAME), `/${VALID_TOKEN}/${BUILD}/index.html`)).status).toBe(
      403,
    );
  });

  it('serves every file of the build with a valid token, never cached and never sending a referrer', async () => {
    const before = checks.calls.length;
    for (const path of ['index.html', 'js/game.js']) {
      const response = await get(previewHost(GAME), `/${VALID_TOKEN}/${BUILD}/${path}`);
      expect(response.status, path).toBe(200);
      expect(response.headers['cache-control'], path).toBe('no-store');
      expect(response.headers['referrer-policy'], path).toBe('no-referrer');
    }
    const previewCalls = checks.calls.slice(before);
    expect(previewCalls.map((call) => call.path)).toEqual([
      '/internal/preview-check',
      '/internal/preview-check',
    ]);
    expect(previewCalls[0]?.headers['x-zappyo-preview-token']).toBe(VALID_TOKEN);
    expect(previewCalls[0]?.headers['x-internal-secret']).toBe(secret);
  });

  it('answers 404 for a missing file behind a valid token', async () => {
    expect((await get(previewHost(GAME), `/${VALID_TOKEN}/${BUILD}/missing.js`)).status).toBe(404);
  });

  it('serves a submission’s preview build from the folder the check names', async () => {
    for (const path of ['index.html', 'js/game.js']) {
      const response = await get(
        previewHost(PREVIEW_KEY),
        `/${SUBMISSION_TOKEN}/${SUBMISSION_BUILD}/${path}`,
      );
      expect(response.status, path).toBe(200);
      expect(response.headers['cache-control'], path).toBe('no-store');
      expect(response.headers['referrer-policy'], path).toBe('no-referrer');
    }
    // The token opens only its own build, on its own host.
    expect(
      (await get(previewHost(PREVIEW_KEY), `/${SUBMISSION_TOKEN}/${BUILD}/index.html`)).status,
    ).toBe(403);
    expect(
      (await get(previewHost(GAME), `/${SUBMISSION_TOKEN}/${SUBMISSION_BUILD}/index.html`)).status,
    ).toBe(403);
  });

  it('answers 404 when the check names no folder, another game’s, another build’s or a bad one', async () => {
    expect((await get(previewHost(GAME), `/${NO_PREFIX_TOKEN}/${BUILD}/index.html`)).status).toBe(
      404,
    );
    expect(
      (await get(previewHost(OTHER_GAME), `/${OTHER_GAME_PREFIX_TOKEN}/${BUILD}/index.html`))
        .status,
    ).toBe(404);
    expect(
      (await get(previewHost(PREVIEW_KEY), `/${OTHER_BUILD_PREFIX_TOKEN}/${BUILD}/index.html`))
        .status,
    ).toBe(404);
    expect(
      (
        await get(
          previewHost(PREVIEW_KEY),
          `/${ESCAPING_PREFIX_TOKEN}/${SUBMISSION_BUILD}/index.html`,
        )
      ).status,
    ).toBe(404);
  });
});

describe('cookies on game hosts (decision 0016, rule 5.5)', () => {
  it('sets none on a game or preview host, served or refused', async () => {
    const answers = [
      await get(gameHost(GAME), `/${BUILD}/index.html`),
      await get(gameHost(GAME), `/${BUILD}/js/game.js`),
      await get(gameHost(DISABLED_GAME), `/${BUILD}/index.html`),
      await get(gameHost(GAME), `/${BUILD}/missing.js`),
      await get(previewHost(GAME), `/${VALID_TOKEN}/${BUILD}/index.html`),
      await get(previewHost(GAME), `/${VALID_TOKEN}/${BUILD}/js/game.js`),
      await get(previewHost(GAME), `/made-up-token-0123456789/${BUILD}/index.html`),
    ];
    expect(answers.map((answer) => answer.status)).toEqual([200, 200, 404, 404, 200, 200, 403]);
    for (const answer of answers) {
      expect(answer.headers['set-cookie']).toBeUndefined();
    }
  });
});

describe('submitted files are never public', () => {
  it('no game host can name a submission’s preview build', async () => {
    for (const host of [gameHost(GAME), gameHost(PREVIEW_KEY), gameHost(SUBMISSION.slice(0, 8))]) {
      expect((await get(host, `/${SUBMISSION_BUILD}/index.html`)).status, host).toBe(404);
      expect((await get(host, `/${SUBMISSION_BUILD}/js/game.js`)).status, host).toBe(404);
    }
    // A path that climbs above the root is refused by nginx itself (400) before any key is built.
    const climbing = await get(
      gameHost(GAME),
      `/${BUILD}/../../../submissions/${SUBMISSION}/builds/${SUBMISSION_BUILD}/index.html`,
    );
    expect([400, 404]).toContain(climbing.status);
  });

  it('the media host serves neither submission files nor quarantined uploads', async () => {
    for (const path of [
      `/${SUBMISSION_FOLDER}/index.html`,
      `/${storageKeys.submissionImagePreview(SUBMISSION, SUBMISSION_UPLOAD)}`,
      `/${storageKeys.uploadArchive(SUBMISSION_UPLOAD)}`,
      `/media/../${SUBMISSION_FOLDER}/index.html`,
      `/media/%2e%2e/${storageKeys.uploadArchive(SUBMISSION_UPLOAD)}`,
    ]) {
      expect((await get('localhost:8080', path)).status, path).toBe(404);
    }
  });
});

describe('media', () => {
  const keyOf = (variant: string): string =>
    storageKeys.mediaVariant(MEDIA_ASSET, MEDIA_DATE, variant, 'png');

  it('serves a media variant on /media/ with its stored headers', async () => {
    const response = await get('localhost:8080', `/${keyOf('w640')}`);
    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toBe('image/png');
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    // The website's pages are the same site, its cross-origin isolated game page too (FE-0035).
    expect(response.headers['cross-origin-resource-policy']).toBe('same-site');
    expect(response.body.toString()).toBe('png bytes');
  });

  it('never serves originals, other buckets or other paths', async () => {
    expect((await get('localhost:8080', `/${keyOf('original')}`)).status).toBe(404);
    expect((await get('localhost:8080', `/media/${BUILD}.png`)).status).toBe(404);
    expect((await get('localhost:8080', `/games/${GAME}/builds/${BUILD}/js/game.js`)).status).toBe(
      404,
    );
    expect((await get('localhost:8080', `/manifests/${BUILD}.json`)).status).toBe(404);
  });
});
