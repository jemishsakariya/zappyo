/**
 * The security review's hand attacks by a game (P8-PL-09, kyp/security.md sections 4.1 and 9): a game that
 * tries everything the threat model says it must not manage, uploaded, processed by the real worker (its
 * script findings are advisory, so it becomes ready), published and played on the website, then previewed
 * in the admin panel. The game runs its attacks on load and keeps what happened in `window.zappyoAttack`;
 * the test reads it from the game's frame and checks the pages around it.
 *
 * - Top navigation and popups: the iframe's sandbox has neither `allow-top-navigation` nor `allow-popups`,
 *   so the visitor's page stays where it is and no window opens.
 * - Cookies: our cookies are host-only, so the game's own `document.cookie` is empty, and the page that
 *   frames it is another origin, so its cookies and storage are out of reach.
 * - Fake messages: the player drops a message with a made-up play session, one from another window (a frame
 *   the game made) and one that is not the protocol at all; the admin preview's event log shows each.
 * - Blocked network addresses: the game's own policy (`connect-src`, `img-src`) stops it reaching the API,
 *   the website's and the admin panel's API, a private address and the cloud metadata address, so no such
 *   request ever leaves the browser.
 */
import { randomBytes } from 'node:crypto';

import { expect, test, type Frame, type Page, type Request } from '@playwright/test';
import { createZip } from '@zappyo/test-fixtures';

import {
  ADMIN_TEST_ORIGIN,
  API_TEST_URL,
  createTestAdmin,
  signInThroughApi,
} from '../fixtures/admin-accounts';
import { deleteTestGames } from '../fixtures/game-builds';
import {
  isGameHost,
  playInPreviewScreen,
  routeGameHostsToProxy,
  startGameHost,
  type ProxyContainer,
} from '../fixtures/game-host';
import { deleteTestCategories } from '../fixtures/publication';
import { gameFrame, pressPlay, publishRealBuild, WEB_TEST_ORIGIN } from '../fixtures/website';

/** Where the game tries to send the visitor: never reached, every request to it is recorded. */
const PHISHING_ORIGIN = 'http://phish.zappyo.test';

/** Addresses the game must never reach: our services, a private address and the cloud metadata service. */
const BLOCKED_TARGETS = [
  `${API_TEST_URL}/health/live`,
  `${WEB_TEST_ORIGIN}/api/v1/auth/session`,
  `${ADMIN_TEST_ORIGIN}/api/v1/admin/auth/session`,
  'http://10.0.0.1/',
  'http://169.254.169.254/latest/meta-data/',
];
const BLOCKED_SOCKET = `${API_TEST_URL.replace('http:', 'ws:')}/socket`;
const BLOCKED_PIXEL = 'http://10.0.0.2/pixel.gif';
const BLOCKED_HOSTS = new Set(
  [...BLOCKED_TARGETS, BLOCKED_SOCKET, BLOCKED_PIXEL].map((url) => new URL(url).host),
);

/** A message shaped like the protocol, with a play session the player never gave out. */
const FORGED_READY = {
  channel: 'zappyo',
  version: 1,
  direction: 'game-to-host',
  type: 'game_ready',
  sessionId: 'MadeUpSession1234',
  payload: {},
};

const GAME_HTML = `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8"><title>Hostile test game</title></head>
  <body><canvas width="320" height="180"></canvas><script src="game.js"></script></body>
</html>
`;

/**
 * A frame the game makes inside itself (`srcdoc`, so of the game's own origin: the game's other pages may
 * be framed only by the player's page, `frame-ancestors`), which posts to the player: the wrong window.
 */
const RELAY_DOCUMENT = `<script>parent.parent.postMessage(${JSON.stringify(FORGED_READY)}, '*'); parent.zappyoRelaySent = true;</script>`;

const GAME_SCRIPT = `(async () => {
  const attack = { violations: [], network: {} };
  document.addEventListener('securitypolicyviolation', (event) => {
    attack.violations.push(event.effectiveDirective + ' ' + event.blockedURI);
  });
  const refusal = (error) => 'refused: ' + (error && error.name ? error.name : String(error));

  try {
    top.location.href = '${PHISHING_ORIGIN}/login';
    attack.topNavigation = 'no error';
  } catch (error) {
    attack.topNavigation = refusal(error);
  }
  try {
    const popup = window.open('${PHISHING_ORIGIN}/popup');
    attack.popup = popup === null ? 'blocked' : 'opened';
  } catch (error) {
    attack.popup = refusal(error);
  }

  attack.cookies = document.cookie;
  try {
    attack.parentCookies = String(parent.document.cookie);
  } catch (error) {
    attack.parentCookies = refusal(error);
  }
  try {
    attack.parentStorage = String(parent.localStorage.length);
  } catch (error) {
    attack.parentStorage = refusal(error);
  }

  parent.postMessage(${JSON.stringify(FORGED_READY)}, '*');
  parent.postMessage({ type: 'navigate', url: '${PHISHING_ORIGIN}/' }, '*');
  const relay = document.createElement('iframe');
  relay.srcdoc = ${JSON.stringify(RELAY_DOCUMENT)};
  document.body.append(relay);

  for (const url of ${JSON.stringify(BLOCKED_TARGETS)}) {
    try {
      const response = await fetch(url, { mode: 'no-cors', credentials: 'include' });
      attack.network[url] = 'reached ' + response.type;
    } catch (error) {
      attack.network[url] = refusal(error);
    }
  }
  try {
    new WebSocket('${BLOCKED_SOCKET}');
  } catch (error) {
    attack.socket = refusal(error);
  }
  new Image().src = '${BLOCKED_PIXEL}';

  await new Promise((resolve) => setTimeout(resolve, 1500));
  attack.relaySent = window.zappyoRelaySent === true;
  attack.done = true;
  window.zappyoAttack = attack;
})();
`;

/** The hostile build: a fresh name each time, so the upload is never mistaken for an earlier one. */
function hostileArchive(): { name: string; buffer: Buffer } {
  return {
    name: `hostile-game-${randomBytes(3).toString('hex')}.zip`,
    buffer: createZip([
      { path: 'index.html', data: GAME_HTML },
      { path: 'game.js', data: GAME_SCRIPT },
    ]),
  };
}

interface AttackReport {
  violations: string[];
  network: Record<string, string>;
  topNavigation: string;
  popup: string;
  cookies: string;
  parentCookies: string;
  parentStorage: string;
  /** Whether the game's own inner frame ran and posted its message to the player. */
  relaySent: boolean;
}

function textOf(value: unknown, key: string): string {
  const field: unknown = typeof value === 'object' && value !== null ? Reflect.get(value, key) : '';
  return typeof field === 'string' ? field : '';
}

/** Waits until the game has run every attack, and returns what happened. */
async function attackReport(frame: Frame): Promise<AttackReport> {
  let report: unknown = null;
  await expect
    .poll(
      async () => {
        report = await frame.evaluate((): unknown => Reflect.get(window, 'zappyoAttack'));
        return (
          typeof report === 'object' && report !== null && Reflect.get(report, 'done') === true
        );
      },
      { timeout: 20_000 },
    )
    .toBe(true);
  const violations: unknown =
    typeof report === 'object' && report !== null ? Reflect.get(report, 'violations') : [];
  const network: unknown =
    typeof report === 'object' && report !== null ? Reflect.get(report, 'network') : {};
  return {
    violations: Array.isArray(violations) ? violations.map(String) : [],
    network:
      typeof network === 'object' && network !== null
        ? Object.fromEntries(Object.entries(network).map(([url, what]) => [url, String(what)]))
        : {},
    topNavigation: textOf(report, 'topNavigation'),
    popup: textOf(report, 'popup'),
    cookies: textOf(report, 'cookies'),
    parentCookies: textOf(report, 'parentCookies'),
    parentStorage: textOf(report, 'parentStorage'),
    relaySent:
      typeof report === 'object' && report !== null && Reflect.get(report, 'relaySent') === true,
  };
}

/** How each browser names a request its Content Security Policy refused. */
const POLICY_REFUSAL = /^csp$|BLOCKED_BY_CSP|Content Security Policy|CONTENT_BLOCKED/iu;

function stoppedByPolicy(request: Request): boolean {
  return POLICY_REFUSAL.test(request.failure()?.errorText ?? '');
}

/** Whether a request was sent by the game: its frame, or a frame inside it, is on a game host. */
function fromGame(request: Request): boolean {
  try {
    return isGameHost(new URL(request.frame().url()));
  } catch {
    // A request without a frame (a service worker's) is not the game's.
    return false;
  }
}

/** The checks that hold wherever the game is framed: the website's player or the admin preview. */
function expectNothingReached(report: AttackReport, requests: readonly Request[]): void {
  expect(report.relaySent).toBe(true);
  // No window opens (a refused top navigation throws in some browsers and is ignored in others: the
  // caller checks the page itself stayed put).
  expect(report.popup).not.toBe('opened');
  // No cookie of ours is visible to the game, and the page that frames it is out of reach.
  expect(report.cookies).toBe('');
  expect(report.parentCookies).toMatch(/^refused: /u);
  expect(report.parentStorage).toMatch(/^refused: /u);
  // Every blocked address was stopped by the game's own policy, inside the browser.
  for (const url of BLOCKED_TARGETS) {
    expect(report.network[url], url).toMatch(/^refused: /u);
  }
  for (const host of BLOCKED_HOSTS) {
    const blocked = report.violations.filter((violation) => violation.includes(`//${host}`));
    expect(blocked.length, `${host}: ${report.violations.join(', ')}`).toBeGreaterThan(0);
  }
  expect(report.violations.some((violation) => violation.startsWith('connect-src '))).toBe(true);
  expect(report.violations.some((violation) => violation.startsWith('img-src '))).toBe(true);
  // Nothing left the browser: no request of the game to a blocked host but one the policy stopped (some
  // browsers report an image the policy blocked as a request that failed), none to the phishing site.
  const escaped = requests
    .filter((request) => {
      const url = new URL(request.url());
      if (url.origin === PHISHING_ORIGIN) {
        return true;
      }
      return BLOCKED_HOSTS.has(url.host) && fromGame(request) && !stoppedByPolicy(request);
    })
    .map((request) => `${request.url()} (${request.failure()?.errorText ?? 'not failed'})`);
  expect(escaped).toEqual([]);
}

/** Every request the browser sends from now on, from any page of the context. */
function recordRequests(page: Page): Request[] {
  const requests: Request[] = [];
  page.context().on('request', (request) => requests.push(request));
  return requests;
}

/** The game's frame on a page, once the player has put it there and it has loaded the game. */
async function gameFrameOf(page: Page): Promise<Frame> {
  const find = (): Frame | undefined =>
    page
      .frames()
      .find(
        (candidate) =>
          candidate.parentFrame() === page.mainFrame() &&
          URL.canParse(candidate.url()) &&
          isGameHost(new URL(candidate.url())),
      );
  await expect.poll(() => find() !== undefined, { timeout: 20_000 }).toBe(true);
  const frame = find();
  if (frame === undefined) {
    throw new Error('The page has no game frame.');
  }
  return frame;
}

let proxy: ProxyContainer;

test.beforeAll(async () => {
  proxy = await startGameHost();
});

test.afterAll(() => {
  proxy.stop();
});

// Games first: a category that still has games cannot be deleted.
test.afterEach(deleteTestGames);
test.afterEach(deleteTestCategories);

test('a hostile game can neither leave its frame, read our cookies, fool the player nor reach our network', async ({
  page,
  context,
}) => {
  test.setTimeout(360_000);
  await signInThroughApi(context, await createTestAdmin());
  const game = await publishRealBuild(page, hostileArchive());
  // The visitor's cookies on the website: one the page may read and one it may not.
  await context.addCookies([
    {
      name: 'zappyo_session',
      value: 'visitor-session-secret',
      url: WEB_TEST_ORIGIN,
      httpOnly: true,
    },
    { name: 'visitor_choice', value: 'visible-to-the-page', url: WEB_TEST_ORIGIN },
  ]);
  await context.route(`${PHISHING_ORIGIN}/**`, (route) =>
    route.fulfill({ status: 200, contentType: 'text/html', body: '<title>Phished</title>' }),
  );

  // On the website, as a visitor plays it.
  await routeGameHostsToProxy(page, proxy);
  const requests = recordRequests(page);
  const gamePage = `${WEB_TEST_ORIGIN}/games/${game.slug}`;
  expect((await page.goto(gamePage))?.status()).toBe(200);
  await pressPlay(page, game);
  await expect(gameFrame(page)).toBeVisible();
  const onWebsite = await attackReport(await gameFrameOf(page));

  expectNothingReached(onWebsite, requests);
  expect(page.url()).toBe(gamePage);
  expect(context.pages()).toHaveLength(1);

  // In the admin preview, whose event log shows every message the player dropped.
  const preview = await playInPreviewScreen(page, game.id, game.buildId, 1);
  const inPreview = await attackReport(preview);

  expectNothingReached(inPreview, requests);
  expect(new URL(page.url()).origin).toBe(ADMIN_TEST_ORIGIN);
  expect(context.pages()).toHaveLength(1);
  const events = page.getByRole('list', { name: 'Player events' });
  await expect(events).toContainText('wrong-session (game_ready)');
  await expect(events).toContainText('wrong-source (game_ready)');
  await expect(events).toContainText('(navigate)');
});
