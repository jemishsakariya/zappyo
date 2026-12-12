/**
 * Scenario 5, "Admin previews the game" (kyp/testing.md section 4), the browser side built with P2-BE-19:
 * a private build preview plays inside the admin's iframe (kyp/backend/game-pipeline.md section 11,
 * BE-0007). It also covers part of scenario 21: a draft build is never served without its token. Everything on the way is real: the API issues the preview URL, a copy of the local
 * proxy (the same image and templates as docker-compose.yml) asks the API's `/internal/preview-check` for
 * every file, and serves the build from Garage with the headers the API returned.
 *
 * Browsers cannot reach `preview-{gameKey}.games.localhost:8080` here (that port is the developer's own
 * proxy, which asks the development API), so the test forwards those requests to the test proxy with the
 * same Host header and hands its answer back unchanged: the browser enforces the proxy's real headers.
 * The first tests frame the game from a small page served on the admin panel's origin; the last ones open
 * the panel's own preview screen (P2-AD-19), signed in, and play the build there.
 */
import { randomBytes } from 'node:crypto';
import http from 'node:http';

import { expect, test, type Frame, type Page, type Request, type Route } from '@playwright/test';
import { startProxyContainer, type ProxyContainer } from '@proxy-tests/proxy-container';
import { createStorage, parseStorageConfig, storageKeys, type Storage } from '@zappyo/storage';
import pg from 'pg';

import {
  ADMIN_TEST_ORIGIN,
  API_TEST_PORT,
  API_TEST_URL,
  createTestAdmin,
  signInThroughApi,
  type TestAdmin,
} from '../fixtures/admin-accounts';

const GAME_HTML = `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8"><title>Preview test game</title></head>
  <body><canvas id="screen" width="320" height="180"></canvas><script src="game.js"></script></body>
</html>
`;

/**
 * The game: loads a relative asset (which must carry the token too), tries a host that is not in its
 * network allowlist (the policy must block it), then tells the page that frames it what happened.
 */
const GAME_SCRIPT = `(async () => {
  const report = { type: 'zappyo-e2e-game', ran: true };
  try {
    const response = await fetch('assets/level.json');
    report.level = response.ok ? (await response.json()).name : 'status ' + response.status;
  } catch (error) {
    report.level = 'failed: ' + error;
  }
  report.blocked = await new Promise((resolve) => {
    document.addEventListener(
      'securitypolicyviolation',
      (event) => resolve(event.effectiveDirective || event.violatedDirective),
      { once: true },
    );
    fetch('https://blocked.example.com/score').catch(() => undefined);
    setTimeout(() => resolve('nothing blocked'), 5000);
  });
  parent.postMessage(report, '*');
})();
`;

const LEVEL_JSON = JSON.stringify({ name: 'Level one' });

/** Builds the page that frames the preview, the way the admin panel's preview screen will. */
function framingPage(previewUrl: string): string {
  return `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8"><title>Preview</title></head>
  <body>
    <output id="result"></output>
    <iframe id="game" title="Preview test game" sandbox="allow-scripts allow-same-origin"
      referrerpolicy="strict-origin-when-cross-origin" src="${previewUrl}"></iframe>
    <script>
      window.addEventListener('message', (event) => {
        document.getElementById('result').textContent = JSON.stringify({ origin: event.origin, ...event.data });
      });
    </script>
  </body>
</html>
`;
}

function requiredEnv(name: string): string {
  // eslint-disable-next-line no-restricted-properties -- test support reads the .env the config loaded
  const value = process.env[name];
  if (value === undefined || value === '') {
    throw new Error(`${name} must be set for the end-to-end tests (see .env.example).`);
  }
  return value;
}

function readText(value: unknown, path: readonly string[]): string {
  let current: unknown = value;
  for (const key of path) {
    current =
      typeof current === 'object' && current !== null ? Reflect.get(current, key) : undefined;
  }
  if (typeof current !== 'string') {
    throw new Error(`Expected text at ${path.join('.')}`);
  }
  return current;
}

interface SeededBuild {
  gameId: string;
  gameKey: string;
  buildId: string;
}

/** The builds this worker seeded, removed again after its tests. */
const seededBuilds: SeededBuild[] = [];

/** A draft game with one READY build, as upload and processing leave it, with its files in Garage. */
async function seedDraftBuild(storage: Storage): Promise<SeededBuild> {
  const gameKey = `e2e${randomBytes(4).toString('hex')}`;
  const client = new pg.Client({ connectionString: requiredEnv('DATABASE_URL') });
  await client.connect();
  let seeded: SeededBuild;
  try {
    const game = await client.query<{ id: string }>(
      `insert into games (id, game_key, slug, title, integration_method, updated_at)
       values (uuidv7(), $1, $2, 'Preview test game', 'ZIP_UPLOAD', now()) returning id`,
      [gameKey, `preview-${gameKey}`],
    );
    const gameId = game.rows[0]?.id ?? '';
    const build = await client.query<{ id: string }>(
      `insert into game_builds (id, game_id, version_number, status, storage_prefix, entry_point, updated_at)
       values (uuidv7(), $1, 1, 'READY', $2, 'index.html', now()) returning id`,
      [gameId, `games/${gameKey}/builds/`],
    );
    seeded = { gameId, gameKey, buildId: build.rows[0]?.id ?? '' };
    seededBuilds.push(seeded);
  } finally {
    await client.end();
  }
  const files: ReadonlyArray<[string, string, string]> = [
    ['index.html', GAME_HTML, 'text/html; charset=utf-8'],
    ['game.js', GAME_SCRIPT, 'text/javascript'],
    ['assets/level.json', LEVEL_JSON, 'application/json'],
  ];
  for (const [path, body, contentType] of files) {
    await storage.putObject(
      'games',
      storageKeys.buildFile(seeded.gameKey, seeded.buildId, path),
      body,
      { contentType },
    );
  }
  return seeded;
}

/** Signs the admin in through the API and asks for the build's preview URL, as the admin panel does. */
async function requestPreviewUrl(admin: TestAdmin, build: SeededBuild): Promise<string> {
  const headers = { origin: ADMIN_TEST_ORIGIN };
  const login = await fetch(`${API_TEST_URL}/v1/admin/auth/login`, {
    method: 'POST',
    headers: { ...headers, 'content-type': 'application/json' },
    body: JSON.stringify({ email: admin.email, password: admin.password }),
  });
  expect(login.ok, await login.clone().text()).toBe(true);
  const cookie =
    login.headers
      .getSetCookie()
      .find((value) => value.startsWith('zappyo_admin='))
      ?.split(';')[0] ?? '';
  const session: unknown = await (
    await fetch(`${API_TEST_URL}/v1/admin/auth/session`, { headers: { ...headers, cookie } })
  ).json();
  const response = await fetch(
    `${API_TEST_URL}/v1/admin/games/${build.gameId}/builds/${build.buildId}/preview-token`,
    {
      method: 'POST',
      headers: { ...headers, cookie, 'x-csrf-token': readText(session, ['data', 'csrfToken']) },
    },
  );
  const body: unknown = await response.json();
  expect(response.status, JSON.stringify(body)).toBe(200);
  return readText(body, ['data', 'url']);
}

interface ProxyAnswer {
  status: number;
  headers: Record<string, string>;
  body: Buffer;
}

/** A GET to the test proxy with the URL's own Host header, as if DNS had sent it there. */
async function askProxy(proxy: ProxyContainer, url: URL): Promise<ProxyAnswer> {
  return new Promise((resolve, reject) => {
    const request = http.request(
      {
        host: '127.0.0.1',
        port: proxy.port,
        path: `${url.pathname}${url.search}`,
        method: 'GET',
        headers: { host: url.host },
      },
      (response) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => chunks.push(chunk));
        response.on('error', reject);
        response.on('end', () => {
          const headers: Record<string, string> = {};
          for (const [name, value] of Object.entries(response.headers)) {
            if (value !== undefined) {
              headers[name] = Array.isArray(value) ? value.join(', ') : value;
            }
          }
          resolve({ status: response.statusCode ?? 0, headers, body: Buffer.concat(chunks) });
        });
      },
    );
    request.on('error', reject);
    request.end();
  });
}

/**
 * Sends the page's requests for game hosts to the test proxy. Returns the URLs it served with `200`, so a
 * test can tell a file was delivered even when the browser then refuses to use it.
 */
async function routeGameHostsToProxy(page: Page, proxy: ProxyContainer): Promise<string[]> {
  const served: string[] = [];
  await page.route(
    (url) => url.hostname.endsWith('.games.localhost'),
    async (route: Route) => {
      const url = route.request().url();
      const answer = await askProxy(proxy, new URL(url));
      await route.fulfill({ status: answer.status, headers: answer.headers, body: answer.body });
      if (answer.status === 200) {
        served.push(url);
      }
    },
  );
  return served;
}

/** Every request the page sends to a game host, to check what went with it. */
function watchGameHostRequests(page: Page): Request[] {
  const requests: Request[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).hostname.endsWith('.games.localhost')) {
      requests.push(request);
    }
  });
  return requests;
}

/** Opens the panel's preview screen for the build and presses Play. Returns the game's frame. */
async function playInPreviewScreen(page: Page, build: SeededBuild): Promise<Frame> {
  await page.goto(`/games/${build.gameId}/builds/${build.buildId}/preview`);
  await expect(page.getByRole('heading', { level: 2, name: 'Preview of version 1' })).toBeVisible();
  await page.getByRole('button', { name: /^Play / }).click();
  await expect(page.getByRole('list', { name: 'Player events' })).toContainText('Ready after', {
    timeout: 15_000,
  });
  const frame = page.frames().find((candidate) => candidate.url().includes('.games.localhost'));
  if (frame === undefined) {
    throw new Error('The preview did not frame the game host.');
  }
  return frame;
}

/** Opens a page on `origin` that frames the preview. */
async function openFramingPage(page: Page, origin: string, previewUrl: string): Promise<void> {
  const pageUrl = `${origin}/e2e/build-preview`;
  await page.route(pageUrl, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'text/html; charset=utf-8',
      body: framingPage(previewUrl),
    });
  });
  await page.goto(pageUrl);
}

let proxy: ProxyContainer;
let storage: Storage;
let admin: TestAdmin;

test.beforeAll(async () => {
  // eslint-disable-next-line no-restricted-properties -- the STORAGE_* values of the .env the config loaded
  storage = createStorage(parseStorageConfig(process.env));
  proxy = await startProxyContainer({
    checkServicePort: API_TEST_PORT,
    environment: {
      API_INTERNAL_SECRET: requiredEnv('API_INTERNAL_SECRET'),
      STORAGE_BUCKET_GAMES: requiredEnv('STORAGE_BUCKET_GAMES'),
      STORAGE_BUCKET_MEDIA: requiredEnv('STORAGE_BUCKET_MEDIA'),
    },
  });
  admin = await createTestAdmin();
});

/** Removes the seeded games (their builds go with them) and their files. */
async function removeSeededBuilds(): Promise<void> {
  const client = new pg.Client({ connectionString: requiredEnv('DATABASE_URL') });
  await client.connect();
  try {
    await client.query('delete from games where id = any($1::uuid[])', [
      seededBuilds.map((build) => build.gameId),
    ]);
  } finally {
    await client.end();
  }
  for (const build of seededBuilds) {
    await storage.deletePrefix('games', storageKeys.buildPrefix(build.gameKey, build.buildId));
  }
  seededBuilds.length = 0;
}

test.afterAll(async () => {
  await removeSeededBuilds();
  proxy.stop();
  storage.close();
});

test('a draft build plays inside the admin iframe through its preview URL', async ({ page }) => {
  const build = await seedDraftBuild(storage);
  const previewUrl = await requestPreviewUrl(admin, build);
  const preview = new URL(previewUrl);
  expect(preview.hostname).toBe(`preview-${build.gameKey}.games.localhost`);

  await routeGameHostsToProxy(page, proxy);
  await openFramingPage(page, ADMIN_TEST_ORIGIN, previewUrl);

  await expect(page.locator('#result')).not.toBeEmpty({ timeout: 15_000 });
  const report: unknown = JSON.parse((await page.locator('#result').textContent()) ?? '');
  expect(report).toMatchObject({
    origin: preview.origin,
    type: 'zappyo-e2e-game',
    ran: true,
    level: 'Level one',
  });
  // The game's own headers came from the API's check: other hosts are off limits.
  expect(readText(report, ['blocked'])).toMatch(/^connect-src/);
});

test('the preview is served with the per-game headers, uncached and without a referrer', async () => {
  const build = await seedDraftBuild(storage);
  const preview = new URL(await requestPreviewUrl(admin, build));

  const answer = await askProxy(proxy, preview);

  expect(answer.status, proxy.logs()).toBe(200);
  expect(answer.headers['content-type']).toBe('text/html; charset=utf-8');
  expect(answer.headers['content-security-policy']).toContain(
    `frame-ancestors ${ADMIN_TEST_ORIGIN}`,
  );
  expect(answer.headers['permissions-policy']).toContain('camera=()');
  expect(answer.headers['cache-control']).toBe('no-store');
  expect(answer.headers['referrer-policy']).toBe('no-referrer');
  expect(answer.headers['cross-origin-opener-policy']).toBeUndefined();
});

test('the proxy refuses a preview with a bad token, and the published host never serves a draft', async () => {
  const build = await seedDraftBuild(storage);
  const preview = new URL(await requestPreviewUrl(admin, build));
  const [, token = '', buildId = '', ...rest] = preview.pathname.split('/');
  const filePath = rest.join('/');
  const withPath = (path: string): URL => new URL(path, preview.origin);

  // A token that was changed, a token after the build id instead of before it, and no token.
  const changedToken = `${token.slice(0, -2)}${token.endsWith('AA') ? 'BB' : 'AA'}`;
  expect((await askProxy(proxy, withPath(`/${changedToken}/${buildId}/${filePath}`))).status).toBe(
    403,
  );
  expect((await askProxy(proxy, withPath(`/${buildId}/${token}/${filePath}`))).status).toBe(403);
  expect((await askProxy(proxy, withPath(`/${buildId}/${filePath}`))).status).toBe(403);

  // The same build on the published host: a draft is never served there.
  const published = new URL(`http://${build.gameKey}.games.localhost:8080/${buildId}/${filePath}`);
  expect((await askProxy(proxy, published)).status).toBe(404);
  // The URL as the API issued it still works.
  expect((await askProxy(proxy, preview)).status).toBe(200);
});

test('no other site may frame the preview', async ({ page }) => {
  const build = await seedDraftBuild(storage);
  const previewUrl = await requestPreviewUrl(admin, build);
  const served = await routeGameHostsToProxy(page, proxy);

  await openFramingPage(page, 'http://elsewhere.zappyo.test', previewUrl);

  await expect.poll(() => served.includes(previewUrl)).toBe(true);
  // The game would report within a second; its document was served, but the browser refused to frame it.
  await page.waitForTimeout(3_000);
  await expect(page.locator('#result')).toBeEmpty();
});

test("the panel's preview screen plays the build, and no admin cookie goes to the game host", async ({
  page,
  context,
}) => {
  const build = await seedDraftBuild(storage);
  await signInThroughApi(context, admin);
  const served = await routeGameHostsToProxy(page, proxy);
  const gameHostRequests = watchGameHostRequests(page);

  const frame = await playInPreviewScreen(page, build);

  // The page came through the real proxy and its token check, and the game loaded its own asset.
  expect(new URL(frame.url()).hostname).toBe(`preview-${build.gameKey}.games.localhost`);
  await expect.poll(() => served.some((url) => url.endsWith('/assets/level.json'))).toBe(true);
  expect(gameHostRequests.length).toBeGreaterThan(1);
  for (const request of gameHostRequests) {
    expect(await request.headerValue('cookie')).toBeNull();
  }
});

test.describe("with the game's own security policy switched off", () => {
  // The game's policy already stops it calling a host outside its allowlist (first test). Switched off
  // here, the call leaves the browser, so the test can check the API's own refusal behind it.
  test.use({ bypassCSP: true });

  test('the admin API refuses a call from the previewed game, even with the admin cookie', async ({
    page,
    context,
  }) => {
    const build = await seedDraftBuild(storage);
    await signInThroughApi(context, admin);
    const adminCookie = (await context.cookies(ADMIN_TEST_ORIGIN)).find(
      (cookie) => cookie.name === 'zappyo_admin',
    );
    expect(adminCookie).toBeDefined();
    await routeGameHostsToProxy(page, proxy);
    const frame = await playInPreviewScreen(page, build);
    const gameOrigin = new URL(frame.url()).origin;

    // The browser keeps the admin cookie from a game host's request (another site); the test attaches it,
    // as if it had not, and records the API's answer.
    const answers: Array<{ origin: string | undefined; status: number; body: string }> = [];
    await page.route(`${ADMIN_TEST_ORIGIN}/api/v1/admin/**`, async (route) => {
      if (route.request().frame() !== frame) {
        await route.continue();
        return;
      }
      const headers = await route.request().allHeaders();
      const answer = await route.fetch({
        headers: { ...headers, cookie: `${adminCookie?.name ?? ''}=${adminCookie?.value ?? ''}` },
      });
      answers.push({ origin: headers.origin, status: answer.status(), body: await answer.text() });
      await route.fulfill({ response: answer });
    });

    const target = `${ADMIN_TEST_ORIGIN}/api/v1/admin/games/${build.gameId}/builds/${build.buildId}/preview-token`;
    await frame.evaluate(async (url) => {
      await fetch(url, { method: 'POST', mode: 'no-cors', credentials: 'include' }).catch(
        () => undefined,
      );
    }, target);

    await expect.poll(() => answers.length).toBe(1);
    // Chromium names the game's origin; Firefox and WebKit send `null`, as the game's documents have no
    // referrer. Either way it is not the admin origin. A 403 rather than a 401: the session was accepted,
    // and the request refused for its origin.
    expect([gameOrigin, 'null']).toContain(answers[0]?.origin);
    expect(answers[0]?.status).toBe(403);
    expect(answers[0]?.body).toContain('CSRF_FAILED');
  });
});
