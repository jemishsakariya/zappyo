/**
 * The game host in the end-to-end scenarios: a copy of the local proxy (the same image and templates as
 * docker-compose.yml) that asks the test API's `/internal/…-check` routes for every file and serves the
 * builds from Garage with the headers the API returned (kyp/backend/game-pipeline.md section 11).
 *
 * Browsers cannot reach `*.games.localhost:8080` here (that port is the developer's own proxy, which asks
 * the development API), so a test forwards those requests to the test proxy with the same Host header and
 * hands its answer back with its real headers: the browser enforces them.
 *
 * Against the release stack (decision 0034, `E2E_GAME_HOST_ADDRESS`) no copy is started: the requests go to
 * the stack's own production proxy, over HTTPS with the game host's name, and the run's authority is
 * trusted through NODE_EXTRA_CA_CERTS. The game hosts' names come from `GAME_DOMAIN` and
 * `GAME_DOMAIN_PROTOCOL`, the variables the API makes the game addresses from.
 *
 * One thing the browser's network layer would do is done here: a browser never decodes an answer handed to
 * it (`route.fulfill`), so a file stored pre-compressed (`Content-Encoding: br` or `gzip`, kyp/backend/
 * game-pipeline.md section 10) is decoded before it is handed over, keeping every header. That is what a
 * page sees on a real connection: the decoded file, with the `Content-Encoding` header still on the answer.
 */
import http, { type IncomingMessage } from 'node:http';
import https from 'node:https';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';

import { expect, type Frame, type Page, type Request, type Route } from '@playwright/test';
import { optionalEnv, requiredEnv } from '@admin-tests/test-env';
import { startProxyContainer, type ProxyContainer } from '@proxy-tests/proxy-container';

import { API_TEST_URL } from './admin-accounts';

export type { ProxyContainer };

/** The game hosts' domain with its port, if any (`games.localhost:8080`, `play.zappyo.localhost`). */
function gameDomain(): string {
  return requiredEnv('GAME_DOMAIN');
}

/** `http` locally, `https` on the release stack. */
function gameProtocol(): string {
  return requiredEnv('GAME_DOMAIN_PROTOCOL');
}

/** The published game host's name (`{gameKey}.games.localhost`). */
export function gameHostname(gameKey: string): string {
  return `${gameKey}.${new URL(`http://${gameDomain()}`).hostname}`;
}

/** The preview host's name (`preview-{gameKey}.games.localhost`). */
export function previewHostname(gameKey: string): string {
  return `preview-${gameHostname(gameKey)}`;
}

/** An address on the published game host (`path` without its leading slash). */
export function gameHostUrl(gameKey: string, path: string): URL {
  return new URL(`${gameProtocol()}://${gameKey}.${gameDomain()}/${path}`);
}

/** An address on the preview host (`path` without its leading slash). */
export function previewHostUrl(gameKey: string, path: string): URL {
  return new URL(`${gameProtocol()}://preview-${gameKey}.${gameDomain()}/${path}`);
}

/**
 * Starts the game-host proxy against the test API. Stop it with `proxy.stop()` after the tests. Against
 * the release stack, the stack's proxy instead, which nothing here starts or stops.
 */
export async function startGameHost(): Promise<ProxyContainer> {
  const stackProxy = optionalEnv('E2E_GAME_HOST_ADDRESS');
  if (stackProxy !== undefined) {
    const port = Number(new URL(`https://${stackProxy}`).port || '443');
    return {
      origin: `https://${stackProxy}`,
      port,
      logs: () => 'The release stack proxy: see its Compose logs (pnpm release-stack).',
      stop: () => undefined,
    };
  }
  // The test API's own port, which `E2E_API_URL` can move.
  return startProxyContainer({
    checkServicePort: Number(new URL(API_TEST_URL).port),
    environment: {
      API_INTERNAL_SECRET: requiredEnv('API_INTERNAL_SECRET'),
      STORAGE_BUCKET_GAMES: requiredEnv('STORAGE_BUCKET_GAMES'),
      STORAGE_BUCKET_MEDIA: requiredEnv('STORAGE_BUCKET_MEDIA'),
    },
  });
}

export interface ProxyAnswer {
  status: number;
  headers: Record<string, string>;
  body: Buffer;
}

/**
 * A GET to the test proxy with the URL's own Host header, as if DNS had sent it there. An `https:` URL goes
 * over TLS with the host's name, so the proxy picks the game host and its certificate is checked.
 */
export async function askProxy(proxy: ProxyContainer, url: URL): Promise<ProxyAnswer> {
  return new Promise((resolve, reject) => {
    const target = {
      host: new URL(proxy.origin).hostname,
      port: proxy.port,
      path: `${url.pathname}${url.search}`,
      method: 'GET',
      headers: { host: url.host },
    };
    const onResponse = (response: IncomingMessage): void => {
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
    };
    const request =
      url.protocol === 'https:'
        ? https.request({ ...target, servername: url.hostname }, onResponse)
        : http.request(target, onResponse);
    request.on('error', reject);
    request.end();
  });
}

const DECODERS: Record<string, (body: Buffer) => Buffer> = {
  br: brotliDecompressSync,
  gzip: gunzipSync,
};

/**
 * The answer as a page sees it after the browser's network layer: the body decoded when it was sent with a
 * `Content-Encoding`, every header kept except the length, which was the encoded one.
 */
export function asTheBrowserReceivesIt(answer: ProxyAnswer): Pick<ProxyAnswer, 'headers' | 'body'> {
  const decode = DECODERS[answer.headers['content-encoding'] ?? ''];
  if (decode === undefined) {
    return { headers: answer.headers, body: answer.body };
  }
  const { 'content-length': _encodedLength, ...headers } = answer.headers;
  return { headers, body: decode(answer.body) };
}

/** Whether a URL is on a game host (`{gameKey}.games.localhost` or `preview-{gameKey}.games.localhost`). */
export function isGameHost(url: URL): boolean {
  return url.hostname.endsWith(`.${new URL(`http://${gameDomain()}`).hostname}`);
}

export interface RouteOptions {
  /** Holds back the answers for paths that match, so a test can watch a game load step by step. */
  slowPaths?: RegExp;
  /** Never answers paths that match: a game waiting for one of them never finishes loading. */
  heldPaths?: RegExp;
}

/** How long a slow path's answer is held back. */
const SLOW_ANSWER_MS = 400;

/**
 * Sends the page's requests for game hosts to the test proxy. Returns the URLs it served with `200`, so a
 * test can tell a file was delivered even when the browser then refuses to use it.
 */
export async function routeGameHostsToProxy(
  page: Page,
  proxy: ProxyContainer,
  { slowPaths, heldPaths }: RouteOptions = {},
): Promise<string[]> {
  const served: string[] = [];
  await page.route(isGameHost, async (route: Route) => {
    const url = route.request().url();
    if (heldPaths?.test(new URL(url).pathname) === true) {
      return;
    }
    const answer = await askProxy(proxy, new URL(url));
    if (slowPaths?.test(new URL(url).pathname) === true) {
      await new Promise((resolve) => setTimeout(resolve, SLOW_ANSWER_MS));
    }
    await route.fulfill({ status: answer.status, ...asTheBrowserReceivesIt(answer) });
    if (answer.status === 200) {
      served.push(url);
    }
  });
  return served;
}

/** Every request the page sends to a game host, to check what went with it. */
export function watchGameHostRequests(page: Page): Request[] {
  const requests: Request[] = [];
  page.on('request', (request) => {
    if (isGameHost(new URL(request.url()))) {
      requests.push(request);
    }
  });
  return requests;
}

/** The address the published game host serves a build's file at. */
export function publishedFileUrl(gameKey: string, buildId: string, path: string): URL {
  return gameHostUrl(gameKey, `${buildId}/${path}`);
}

/**
 * Opens the admin panel's preview screen for a build (P2-AD-19) and presses Play. Waits until the player
 * reports the game ready, and returns the game's frame.
 */
export async function playInPreviewScreen(
  page: Page,
  gameId: string,
  buildId: string,
  versionNumber: number,
): Promise<Frame> {
  await page.goto(`/games/${gameId}/builds/${buildId}/preview`);
  await expect(
    page.getByRole('heading', { level: 2, name: `Preview of version ${String(versionNumber)}` }),
  ).toBeVisible();
  await page.getByRole('button', { name: /^Play / }).click();
  await expect(page.getByRole('list', { name: 'Player events' })).toContainText('Ready after', {
    timeout: 15_000,
  });
  const frame = page.frames().find((candidate) => isGameHost(new URL(candidate.url())));
  if (frame === undefined) {
    throw new Error('The preview did not frame the game host.');
  }
  return frame;
}
