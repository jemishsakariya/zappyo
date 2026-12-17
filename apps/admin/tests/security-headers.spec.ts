/**
 * P1-AD-02: every admin response carries the security headers and noindex, the screens run under the
 * enforced Content Security Policy without a single violation, another site cannot frame the panel, and
 * robots.txt disallows everything.
 */
import { expect, test } from '@playwright/test';

import { createTestAdmin, signInThroughApi } from './support/admin-accounts';
import { watchForViolations } from './support/csp-watch';
import { GALLERY_IS_REACHABLE } from './support/gallery';
import { PANEL_ROUTES, SIGN_IN_ROUTES, withUnknownIds } from './support/panel-routes';

/**
 * Screens checked, signed in as a Super Admin: every panel route of the role matrix (P8-AD-05; an id in the
 * route is one that finds nothing, which is enough for the headers and the policy), the sign-in screens and
 * an unknown URL (the 404 screen). The development-only gallery is left out where the production proxy
 * refuses it (the release stack, decision 0036).
 */
const SCREENS = [
  ...PANEL_ROUTES.filter((row) => GALLERY_IS_REACHABLE || row.developmentOnly !== true).map((row) =>
    withUnknownIds(row.route),
  ),
  ...SIGN_IN_ROUTES,
  '/a-page-that-does-not-exist',
];

/** Every `'unsafe-…'` source in a policy, with the directive it is in. */
function unsafeSources(policy: string): string[] {
  return policy.split(';').flatMap((directive) => {
    const [name = '', ...sources] = directive.trim().split(/\s+/);
    return sources
      .filter((source) => source.startsWith("'unsafe-"))
      .map((source) => `${name} ${source}`);
  });
}

test.beforeEach(async ({ context }) => {
  await signInThroughApi(context, await createTestAdmin());
});

test('every screen carries the security headers, noindex and no-store', async ({ page }) => {
  test.setTimeout(120_000);
  for (const path of SCREENS) {
    const response = await page.request.get(path, { maxRedirects: 0 });
    const headers = response.headers();
    expect(headers['content-type'], path).toContain('text/html');

    const policy = headers['content-security-policy'] ?? '';
    expect(policy, path).toContain("default-src 'self'");
    expect(policy, path).toMatch(/script-src 'self' 'nonce-[A-Za-z0-9+/]{22}=='(;|$)/);
    expect(policy, path).toContain("frame-ancestors 'none'");
    // Only a preview screen may frame a game, and only from the game hosts (security.md section 8).
    if (path.endsWith('/preview')) {
      expect(policy, path).toMatch(/frame-src (https?:\/\/\*\.[^ ;']+ ?)+(;|$)/);
    } else {
      expect(policy, path).toContain("frame-src 'none'");
    }
    expect(policy, path).toContain("object-src 'none'");
    expect(policy, path).toContain("base-uri 'none'");
    expect(policy, path).toContain("form-action 'self'");
    expect(policy, path).not.toContain('unsafe-eval');
    // The only relaxation: inline style attributes (Radix positions its popovers with them). Scripts and
    // style elements never run inline without the nonce.
    expect(unsafeSources(policy), path).toEqual(["style-src-attr 'unsafe-inline'"]);

    expect(headers['x-robots-tag'], path).toBe('noindex, nofollow, noarchive');
    expect(headers['x-content-type-options'], path).toBe('nosniff');
    expect(headers['referrer-policy'], path).toBe('strict-origin-when-cross-origin');
    expect(headers['permissions-policy'], path).toContain('geolocation=()');
    expect(headers['x-frame-options'], path).toBe('DENY');
    expect(headers['cache-control'], path).toContain('no-store');

    expect(await response.text(), path).toMatch(
      /<meta name="robots" content="noindex, nofollow, noarchive"\/>/,
    );
  }
});

test('every response gets a new nonce, and the inline scripts carry it', async ({ page }) => {
  const request = page.request;
  const nonceOf = (policy: string | undefined): string | undefined =>
    /'nonce-([^']+)'/.exec(policy ?? '')?.[1];
  const first = nonceOf((await request.get('/')).headers()['content-security-policy']);
  const second = nonceOf((await request.get('/')).headers()['content-security-policy']);
  expect(first).toBeDefined();
  expect(second).not.toBe(first);

  const response = await page.goto('/');
  const nonce = nonceOf(response?.headers()['content-security-policy']);
  const inlineScriptNonces = await page.evaluate(() =>
    [...document.querySelectorAll('script:not([src])')].map((script) =>
      script instanceof HTMLScriptElement ? script.nonce : '',
    ),
  );
  expect(inlineScriptNonces.length).toBeGreaterThan(0);
  expect(new Set(inlineScriptNonces)).toEqual(new Set([nonce]));
});

test('the screens run with no policy violation, including the theme script', async ({ page }) => {
  test.setTimeout(240_000);
  const violations = await watchForViolations(page);
  // A saved theme makes the theme script do real work under the policy.
  await page.addInitScript(() => {
    localStorage.setItem('zappyo:admin-theme:v1', 'light');
  });
  for (const path of SCREENS) {
    await page.goto(path);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await page.waitForLoadState('load');
  }
  expect(await violations()).toEqual([]);
});

test('the development-only gallery is refused behind the production proxy', async ({ page }) => {
  test.skip(
    GALLERY_IS_REACHABLE,
    'Only the release stack runs the production proxy (decision 0036).',
  );
  for (const path of ['/internal/gallery', '/api/internal/health', '/internal/health']) {
    const response = await page.request.get(path, { maxRedirects: 0 });
    expect(response.status(), path).toBe(404);
  }
});

test('another site cannot frame the panel', async ({ page, baseURL }) => {
  const framer = 'http://framer.test/';
  await page.route(framer, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><title>Framer</title><iframe src="${baseURL ?? ''}/"></iframe>`,
    }),
  );

  const panelRequests: string[] = [];
  page.on('request', (request) => {
    if (request.url().startsWith(baseURL ?? 'http://localhost')) {
      panelRequests.push(new URL(request.url()).pathname);
    }
  });

  // Browsers show a refused frame differently (Chromium an error page, WebKit an empty document, Firefox
  // a page Playwright cannot enter), so the test checks what all of them share: the frame asks for the
  // panel, and the panel never runs there, so none of its scripts or styles are fetched.
  await page.goto(framer);
  await page.waitForLoadState('networkidle');
  expect(panelRequests).toContain('/');
  expect(panelRequests.filter((path) => path.startsWith('/_next/'))).toEqual([]);
});

test('robots.txt disallows everything and is also noindex', async ({ page }) => {
  const response = await page.request.get('/robots.txt');
  expect(response.status()).toBe(200);
  expect(await response.text()).toMatch(/User-Agent: \*\s+Disallow: \//);
  expect(response.headers()['x-robots-tag']).toBe('noindex, nofollow, noarchive');
});
