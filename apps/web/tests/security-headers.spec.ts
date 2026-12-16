/**
 * P1-FE-10: every HTML response carries the security headers, the pages run under the Content Security
 * Policy without a single violation, and another site cannot frame ours. P2-FE-04: only game hosts may be
 * framed.
 */
import { expect, test, type Page } from '@playwright/test';

const CSP_HEADER = 'content-security-policy-report-only';
/** Game frames are the only frames allowed: one source, every host under the game domain. */
const GAME_FRAMES_ONLY = /(^|; )frame-src https?:\/\/\*\.[a-z0-9.-]+(:\d+)?;/;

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

test('HTML responses carry the security headers with the expected directives', async ({
  request,
}) => {
  for (const path of ['/', '/internal/gallery', '/a-page-that-does-not-exist']) {
    const response = await request.get(path);
    expect(response.headers()['content-type'], path).toContain('text/html');
    const headers = response.headers();

    const policy = headers[CSP_HEADER] ?? '';
    expect(policy, path).toContain("default-src 'self'");
    expect(policy, path).toMatch(/script-src 'self' 'nonce-[A-Za-z0-9+/]{22}=='(;|$)/);
    expect(policy, path).toContain("frame-ancestors 'none'");
    expect(policy, path).toMatch(GAME_FRAMES_ONLY);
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

/** Where browsers send upload parts: the website's own rule (lib/config.ts). */
function storageUploadOrigin(): string {
  // eslint-disable-next-line no-restricted-properties -- test support reads the .env the config loaded
  const { STORAGE_UPLOAD_ORIGIN, STORAGE_PUBLIC_ENDPOINT, STORAGE_ENDPOINT } = process.env;
  const address = [STORAGE_UPLOAD_ORIGIN, STORAGE_PUBLIC_ENDPOINT, STORAGE_ENDPOINT].find(
    (value) => value !== undefined && value !== '',
  );
  if (address === undefined) {
    throw new Error('Set STORAGE_UPLOAD_ORIGIN or STORAGE_ENDPOINT in .env for the tests.');
  }
  return new URL(address).origin;
}

test('the pages with a protected form or an upload add exactly their own sources (decision 0028)', async ({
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
  const expected: [string, { botCheck: boolean; upload: boolean }][] = [
    ['/submit-game', { botCheck: true, upload: true }],
    ['/submit-game/status', { botCheck: false, upload: true }],
    ['/submit-game/verify', { botCheck: true, upload: false }],
    ['/contact-us', { botCheck: true, upload: false }],
    ['/register', { botCheck: true, upload: false }],
    ['/games/any-game', { botCheck: true, upload: false }],
    ['/', { botCheck: false, upload: false }],
    ['/games', { botCheck: false, upload: false }],
    ['/login', { botCheck: false, upload: false }],
  ];
  for (const [path, sources] of expected) {
    const policy = (await request.get(path)).headers()[CSP_HEADER] ?? '';
    expect(directive(policy, 'script-src').includes(botCheck), path).toBe(sources.botCheck);
    expect(directive(policy, 'frame-src').includes(botCheck), path).toBe(sources.botCheck);
    expect(directive(policy, 'connect-src').includes(upload), path).toBe(sources.upload);
  }
});

test('another site cannot frame ours', async ({ page, baseURL }) => {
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
  // The browser replaces the refused frame with its own error page (chrome-error://… in Chromium).
  const child = await childNavigation;
  expect(child.url()).not.toContain(new URL(baseURL ?? 'http://localhost').host);
  expect(await child.locator('html[data-theme]').count()).toBe(0);
});
