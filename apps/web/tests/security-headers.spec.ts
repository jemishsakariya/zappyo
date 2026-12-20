/**
 * P1-FE-10: every HTML response carries the security headers, the pages run under the Content Security
 * Policy without a single violation, and another site cannot frame ours. P2-FE-04: only game hosts may be
 * framed. P8-FE-07: the policy is enforced, and every test's pages are watched for violations
 * (`support/csp-test.ts`).
 */
import { type Page } from '@playwright/test';

import { fakeBotCheck } from './support/bot-check-fake';
import { createCatalog, removeCatalog } from './support/catalog-state';
import { expect, test } from './support/csp-test';
import { storageUploadOrigin } from './support/database';

const CSP_HEADER = 'content-security-policy';
/**
 * The frames allowed: every host under the game domain, and the bot check's widget, which every page allows
 * because a link keeps the first page's policy (FE-0034). Nothing else.
 */
const GAME_AND_BOT_CHECK_FRAMES_ONLY =
  /(^|; )frame-src https?:\/\/\*\.[a-z0-9.-]+(:\d+)? https:\/\/challenges\.cloudflare\.com;/;

/** Records every CSP violation the page reports, and every console message about the policy. */
async function watchForViolations(page: Page): Promise<() => Promise<string[]>> {
  const consoleProblems: string[] = [];
  page.on('console', (message) => {
    if (/content security policy|permissions-policy/i.test(message.text())) {
      consoleProblems.push(message.text());
    }
  });
  await page.addInitScript(() => {
    const seen: string[] = [];
    Object.defineProperty(window, '__cspViolations', { value: seen });
    document.addEventListener('securitypolicyviolation', (event) => {
      seen.push(`${event.violatedDirective} blocked ${event.blockedURI || 'inline'}`);
    });
  });
  return async () => [
    ...consoleProblems,
    ...(await page.evaluate(() => {
      const value: unknown = Reflect.get(window, '__cspViolations');
      return Array.isArray(value) ? value.map(String) : [];
    })),
  ];
}

test('the policy sends its violation reports to the API through our own /api path (P8-FE-07)', async ({
  request,
  baseURL,
}) => {
  const endpoint = `${baseURL ?? ''}/api/v1/security/csp-reports`;
  const page = await request.get('/');
  const headers = page.headers();

  const policy = headers[CSP_HEADER] ?? '';
  expect(policy).toContain(`report-uri ${endpoint}`);
  expect(policy).toMatch(/(^|; )report-to csp(;|$)/);
  expect(headers['reporting-endpoints']).toBe(`csp="${endpoint}"`);
  // No DSN in tests: the error tracker's host is never allowed (FE-0032).
  expect(policy).not.toContain('sentry');

  // The target takes a report the way a browser sends it: through the website's /api path to the API.
  const report = await request.post(endpoint, {
    headers: { 'content-type': 'application/csp-report' },
    data: JSON.stringify({
      'csp-report': {
        'document-uri': `${baseURL ?? ''}/`,
        'effective-directive': 'img-src',
        'blocked-uri': 'https://tracker.example/pixel.gif',
      },
    }),
  });
  expect(report.status()).toBe(204);
});

test('the policy is enforced, with no report-only copy (P8-FE-07)', async ({ request }) => {
  for (const path of ['/', '/games', '/submit-game', '/a-page-that-does-not-exist']) {
    const headers = (await request.get(path)).headers();
    expect(headers[CSP_HEADER], path).toContain("default-src 'self'");
    expect(headers['content-security-policy-report-only'], path).toBeUndefined();
    // The test server runs on plain HTTP, where asking for HTTPS would break every request.
    expect(headers[CSP_HEADER], path).not.toContain('upgrade-insecure-requests');
  }
});

test('the automatic check fails a test whose page breaks the policy (P8-FE-07)', async ({
  page,
}) => {
  test.fail(true, 'support/csp-test.ts must fail a test with a violation');
  await page.goto('/');
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        document.addEventListener(
          'securitypolicyviolation',
          () => {
            resolve();
          },
          { once: true },
        );
        const script = document.createElement('script');
        script.textContent = 'void 0;';
        document.body.append(script);
      }),
  );
  // One more round trip, so the page's report has reached the test before it ends.
  await page.evaluate(() => document.readyState);
});

test.describe('a violation on purpose', () => {
  // These tests break the policy to see it hold; the automatic violation check is off for them.
  test.use({ cspViolationsAllowed: true });

  test('the enforced policy stops a script it does not allow and reports it (P8-FE-07)', async ({
    page,
  }) => {
    await page.goto('/');
    const outcome = await page.evaluate(
      () =>
        new Promise<{ ran: boolean; directive: string }>((resolve) => {
          document.addEventListener(
            'securitypolicyviolation',
            (event) => {
              resolve({
                ran: Reflect.get(window, '__injected') === true,
                directive: event.effectiveDirective,
              });
            },
            { once: true },
          );
          const script = document.createElement('script');
          script.textContent = 'window.__injected = true;';
          document.body.append(script);
        }),
    );
    expect(outcome).toEqual({ ran: false, directive: 'script-src-elem' });
  });
});

test('HTML responses carry the security headers with the expected directives', async ({
  request,
}) => {
  for (const path of ['/', '/internal/gallery', '/a-page-that-does-not-exist']) {
    const response = await request.get(path);
    expect(response.headers()['content-type'], path).toContain('text/html');
    const headers = response.headers();

    const policy = headers[CSP_HEADER] ?? '';
    expect(policy, path).toContain("default-src 'self'");
    // Our own files, the nonce and the bot check's script (FE-0034); never 'unsafe-inline'.
    expect(policy, path).toMatch(
      /script-src 'self' 'nonce-[A-Za-z0-9+/]{22}==' https:\/\/challenges\.cloudflare\.com(;|$)/,
    );
    expect(policy, path).toContain("frame-ancestors 'none'");
    expect(policy, path).toMatch(GAME_AND_BOT_CHECK_FRAMES_ONLY);
    expect(policy, path).toContain("object-src 'none'");
    expect(policy, path).toContain("base-uri 'self'");
    expect(policy, path).not.toContain('unsafe-eval');

    expect(headers['x-content-type-options'], path).toBe('nosniff');
    expect(headers['referrer-policy'], path).toBe('strict-origin-when-cross-origin');
    expect(headers['permissions-policy'], path).toContain('geolocation=()');
    expect(headers['x-frame-options'], path).toBe('DENY');
    expect(headers['origin-agent-cluster'], path).toBe('?1');
  }
});

test('ordinary pages are not cross-origin isolated: no opener or embedder policy (FE-0035)', async ({
  request,
}) => {
  // Only the page of a hosted game with cross-origin isolation on sends these (P8-FE-12): any other page
  // keeps its ads, its bot check and the consent tool, which those headers can block.
  for (const path of [
    '/',
    '/games',
    '/submit-game',
    '/games/any-game',
    '/a-page-that-does-not-exist',
  ]) {
    const headers = (await request.get(path)).headers();
    expect(headers['cross-origin-opener-policy'], path).toBeUndefined();
    expect(headers['cross-origin-embedder-policy'], path).toBeUndefined();
  }
});

test('every response gets a new nonce, and the inline scripts carry it', async ({
  page,
  request,
}) => {
  const nonceOf = (policy: string | undefined): string | undefined =>
    /'nonce-([^']+)'/.exec(policy ?? '')?.[1];
  const first = nonceOf((await request.get('/')).headers()[CSP_HEADER]);
  const second = nonceOf((await request.get('/')).headers()[CSP_HEADER]);
  expect(first).toBeDefined();
  expect(second).not.toBe(first);

  const response = await page.goto('/');
  const nonce = nonceOf(response?.headers()[CSP_HEADER]);
  const inlineScriptNonces = await page.evaluate(() =>
    [...document.querySelectorAll('script:not([src])')].map((script) =>
      script instanceof HTMLScriptElement ? script.nonce : '',
    ),
  );
  expect(inlineScriptNonces.length).toBeGreaterThan(0);
  expect(new Set(inlineScriptNonces)).toEqual(new Set([nonce]));
});

test('the shell and the gallery run with no CSP violation: theme script, toggle and dialog', async ({
  page,
}) => {
  const violations = await watchForViolations(page);
  // A saved theme makes the theme script do real work under the policy.
  await page.addInitScript(() => {
    localStorage.setItem('zappyo:theme:v1', 'light');
  });

  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.goto('/internal/gallery');
  await page.getByRole('button', { name: 'Switch to dark theme' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  // An open dialog adds a scroll-lock <style> element, which must carry the nonce.
  await page.getByRole('button', { name: 'Open dialog' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.waitForLoadState('load');

  expect(await violations()).toEqual([]);
});

test('every page allows the bot check and the uploads, which a link keeps from the first page (FE-0034)', async ({
  request,
}) => {
  const botCheck = 'https://challenges.cloudflare.com';
  const upload = storageUploadOrigin();
  const directive = (policy: string, name: string): string[] =>
    policy
      .split('; ')
      .find((each) => each.startsWith(`${name} `))
      ?.split(' ')
      .slice(1) ?? [];
  for (const path of ['/', '/games', '/login', '/submit-game', '/contact-us', '/games/any-game']) {
    const policy = (await request.get(path)).headers()[CSP_HEADER] ?? '';
    expect(directive(policy, 'script-src'), path).toContain(botCheck);
    expect(directive(policy, 'frame-src'), path).toContain(botCheck);
    expect(directive(policy, 'connect-src'), path).toContain(upload);
  }
});

test('a protected form reached by a link loads its bot check under the first page’s policy (FE-0034)', async ({
  page,
}) => {
  // A game of its own: the test must not depend on games other specs happen to have published.
  const catalog = await createCatalog({
    categories: [{ name: 'Policy Check', hue: 200 }],
    games: [{ title: 'Policy Check Game', categories: [0] }],
  });
  try {
    const category = catalog.categories[0]?.slug ?? '';
    const game = catalog.games[0]?.slug ?? '';
    const reachedCloudflare = await fakeBotCheck(page, 'pass');
    // The game's category page lists only this game; following its link keeps the category page's policy.
    await page.goto(`/category/${category}`);
    await page.locator(`main a[href="/games/${game}"]`).first().click();
    await expect(page).toHaveURL(`/games/${game}`);
    await page
      .locator('section')
      .filter({ has: page.getByRole('heading', { level: 1 }) })
      .getByRole('button', { name: 'Report a problem' })
      .click();
    // The widget's script loaded: under an enforced policy without its host, the automatic check would fail.
    await expect(
      page.getByRole('dialog', { name: 'Report a problem' }).getByText('Security check (test)'),
    ).toBeVisible();
    expect(reachedCloudflare).toEqual([]);
  } finally {
    await removeCatalog(catalog);
  }
});

test('another site cannot frame ours', async ({ page, baseURL, browserName }) => {
  test.skip(
    browserName === 'firefox',
    'Playwright cannot look into a frame Firefox refuses; the headers that refuse it are checked above in every browser (P8-FE-05).',
  );
  const framer = 'http://framer.test/';
  await page.route(framer, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><title>Framer</title><iframe src="${baseURL ?? ''}/"></iframe>`,
    }),
  );
  const childNavigation = page.waitForEvent(
    'framenavigated',
    (frame) => frame !== page.mainFrame(),
  );

  await page.goto(framer);
  // Chromium puts its own error page in the refused frame (chrome-error://…); WebKit keeps our address on
  // an empty document (P8-FE-05). In both, our page does not render there.
  const child = await childNavigation;
  expect(await child.locator('html[data-theme]').count()).toBe(0);
});
