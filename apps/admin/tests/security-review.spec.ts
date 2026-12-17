/**
 * P8-AD-05: the admin panel's security review (kyp/adminpanel/security.md), one test per line that a
 * browser test can check, against the production build of the panel and the real API. The headers of
 * every route are in `security-headers.spec.ts`; the preview's isolation in `game-build-preview.spec.ts`,
 * `submissions.spec.ts` and end-to-end scenario 5; the expiry of a signed upload URL in the storage
 * package's integration test (an upload URL lives fifteen minutes, too long to wait for here). The plan step lists
 * where each line is checked.
 */
import { randomBytes } from 'node:crypto';

import type { Page } from '@playwright/test';
import { z } from 'zod';

import { createTestAdmin, resetSignInLimits } from './support/admin-accounts';
import { csrfToken } from './support/categories';
import { expect, test } from './support/fixtures';
import { createTestGame, deleteTestGames, markTestGamePublished } from './support/games';
import {
  deleteContactMessages,
  deleteGameReports,
  sendContactMessage,
  sendGameReport,
} from './support/inbox';
import { PANEL_ROUTES, withUnknownIds } from './support/panel-routes';
import { optionalEnv, requiredEnv } from './support/test-env';
import {
  ADMIN_COOKIE_IS_SECURE,
  ADMIN_SESSION_COOKIE,
  ADMIN_TEST_ORIGIN,
} from './support/test-servers';

test.afterEach(deleteTestGames);

/** The origins the panel may reach: itself, the media host and the storage upload host. */
function ownOrigins(): Set<string> {
  const storage = optionalEnv('STORAGE_PUBLIC_ENDPOINT') ?? requiredEnv('STORAGE_ENDPOINT');
  return new Set([
    ADMIN_TEST_ORIGIN,
    new URL(requiredEnv('STORAGE_MEDIA_PUBLIC_BASE_URL')).origin,
    new URL(storage).origin,
  ]);
}

/** A route of the table with every placeholder filled by an id that names nothing. */
/**
 * The heading is there and nothing is loading. The gallery shows its skeletons for good, so on that
 * screen the heading is enough.
 */
async function settled(page: Page): Promise<void> {
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  if (new URL(page.url()).pathname !== '/internal/gallery') {
    await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  }
}

test('the session cookie is HTTP-only, SameSite=Lax, host-only and ends with the session', async ({
  page,
  context,
}) => {
  const admin = await createTestAdmin();
  await resetSignInLimits();
  const response = await page.request.post('/api/v1/admin/auth/login', {
    headers: { origin: ADMIN_TEST_ORIGIN },
    data: { email: admin.email, password: admin.password },
  });
  expect(response.status()).toBe(200);
  const setCookie = response.headers()['set-cookie'] ?? '';
  // Over plain http the name drops `__Host-` and `Secure` (one config value, auth-and-permissions.md
  // section 4); on the release stack, over https, both are there.
  const secure = ADMIN_COOKIE_IS_SECURE ? ' Secure;' : '';
  expect(setCookie).toMatch(
    new RegExp(
      `^${ADMIN_SESSION_COOKIE}=[\\w-]{43}; Max-Age=\\d+; Path=/; HttpOnly;${secure} SameSite=Lax$`,
    ),
  );
  expect(setCookie.toLowerCase()).not.toContain('domain=');
  const maxAge = Number(/Max-Age=(\d+)/.exec(setCookie)?.[1]);
  expect(maxAge).toBeGreaterThan(11 * 3600);
  expect(maxAge).toBeLessThanOrEqual(12 * 3600);

  const [cookie] = (await context.cookies()).filter((item) => item.name === ADMIN_SESSION_COOKIE);
  expect(cookie).toMatchObject({
    httpOnly: true,
    secure: ADMIN_COOKIE_IS_SECURE,
    sameSite: 'Lax',
    path: '/',
    domain: new URL(ADMIN_TEST_ORIGIN).hostname,
  });
  await page.goto('/');
  expect(await page.evaluate(() => document.cookie)).toBe('');
});

test('a change without the CSRF token, or from another origin, is refused', async ({
  page,
  signInAs,
}) => {
  await signInAs();
  const token = await csrfToken(page);
  const body = { displayName: `Csrf ${randomBytes(2).toString('hex')}` };
  const send = (headers: Record<string, string>) =>
    page.request.patch('/api/v1/admin/auth/profile', { headers, data: body });

  const withoutToken = await send({ origin: ADMIN_TEST_ORIGIN });
  expect(withoutToken.status()).toBe(403);
  expect(await withoutToken.json()).toMatchObject({ error: { code: 'CSRF_FAILED' } });

  const wrongToken = await send({ origin: ADMIN_TEST_ORIGIN, 'x-csrf-token': `${token}x` });
  expect(wrongToken.status()).toBe(403);

  for (const origin of ['http://evil.example', 'https://preview-x.zappyo.games', 'null']) {
    const foreign = await send({ origin, 'x-csrf-token': token });
    expect(foreign.status(), origin).toBe(403);
    expect(await foreign.json(), origin).toMatchObject({ error: { code: 'CSRF_FAILED' } });
  }

  const noOrigin = await send({ 'x-csrf-token': token });
  expect(noOrigin.status()).toBe(403);

  // The same request with both is accepted, so the refusals above were the CSRF check.
  expect((await send({ origin: ADMIN_TEST_ORIGIN, 'x-csrf-token': token })).status()).toBe(200);
});

test('no screen of the panel reaches a third-party host', async ({ page, signInAs }) => {
  // Every screen, each a page load.
  test.setTimeout(180_000);
  await signInAs({ roles: ['super-admin'] });
  const allowed = ownOrigins();
  const reached = new Map<string, string>();
  page.on('request', (request) => {
    const url = new URL(request.url());
    if ((url.protocol === 'http:' || url.protocol === 'https:') && !allowed.has(url.origin)) {
      reached.set(url.origin, page.url());
    }
  });
  for (const row of PANEL_ROUTES) {
    await page.goto(withUnknownIds(row.route));
    await settled(page);
  }
  expect(
    Object.fromEntries(reached),
    'third-party origins and the screen that reached them',
  ).toEqual({});
});

test('outside text that looks like HTML shows as text on the contact and report screens', async ({
  page,
  signInAs,
}) => {
  await signInAs({ roles: ['super-admin'] });
  const tag = randomBytes(3).toString('hex');
  const payload = `<img src="x" onerror="window.__zappyoInjected=1"><b>bold ${tag}</b>`;
  const subject = `Injected ${tag}`;
  const title = `Injected game ${tag}`;
  const game = await createTestGame(page, title, []);
  await markTestGamePublished(game.id);
  try {
    await sendContactMessage({
      name: payload,
      email: 'mia@example.test',
      subject,
      message: payload,
    });
    await sendGameReport(game.slug, { reason: 'OTHER', message: payload });

    await page.goto(`/inbox/contact?q=${encodeURIComponent(subject)}`);
    await page.getByRole('button', { name: subject, exact: true }).click();
    const message = page.getByRole('dialog', { name: subject });
    await expect(message.getByText(payload).first()).toBeVisible();
    await expect(message.locator('img[src="x"], b')).toHaveCount(0);

    await page.goto(`/inbox/game-reports?gameId=${game.id}`);
    await settled(page);
    const reportList = await page.request.get(`/api/v1/admin/game-reports?gameId=${game.id}`);
    const reportId = z
      .object({ data: z.array(z.object({ id: z.string() })) })
      .parse(await reportList.json()).data[0]?.id;
    await page.goto(`/inbox/game-reports?open=${reportId ?? ''}`);
    const report = page.getByRole('dialog', { name: `Report about “${title}”` });
    await expect(report.getByText(payload)).toBeVisible();
    await expect(report.locator('img[src="x"], b')).toHaveCount(0);

    expect(await page.evaluate(() => typeof Reflect.get(window, '__zappyoInjected'))).toBe(
      'undefined',
    );
  } finally {
    await deleteContactMessages(subject);
    await deleteGameReports(game.id);
  }
});

const ProvidersSchema = z.object({
  data: z.array(z.object({ id: z.string(), key: z.string(), updatedAt: z.string() })),
});
const AuditListSchema = z.object({ data: z.array(z.object({ id: z.string() })) });

test('a saved secret never comes back: not in an answer, not in the audit log or its drawer', async ({
  page,
  signInAs,
}) => {
  await signInAs({ roles: ['super-admin'] });
  const secret = `secret-${randomBytes(12).toString('hex')}`;
  const headers = { origin: ADMIN_TEST_ORIGIN, 'x-csrf-token': await csrfToken(page) };
  const providers = ProvidersSchema.parse(
    await (await page.request.get('/api/v1/admin/ads/providers')).json(),
  ).data;
  const adsense = providers.find((provider) => provider.key === 'adsense_display');
  if (adsense === undefined) {
    throw new Error('The AdSense provider row is missing. Run pnpm db:seed.');
  }
  const providerUrl = `/api/v1/admin/ads/providers/${adsense.id}`;
  const saved = await page.request.patch(providerUrl, {
    headers,
    data: { secrets: { reportingRefreshToken: secret }, updatedAt: adsense.updatedAt },
  });
  expect(saved.status()).toBe(200);
  try {
    expect(await saved.text()).not.toContain(secret);
    for (const url of [
      '/api/v1/admin/ads/providers',
      providerUrl,
      '/api/v1/admin/ads/overview',
      '/api/v1/admin/dashboard',
    ]) {
      const answer = await page.request.get(url);
      expect(await answer.text(), url).not.toContain(secret);
    }
    const audit = AuditListSchema.parse(
      await (
        await page.request.get(`/api/v1/admin/audit-logs?entityId=${adsense.id}&pageSize=5`)
      ).json(),
    ).data;
    const newest = audit[0];
    expect(newest).toBeDefined();
    const entry = await page.request.get(`/api/v1/admin/audit-logs/${newest?.id ?? ''}`);
    expect(entry.status()).toBe(200);
    expect(await entry.text()).not.toContain(secret);

    await page.goto(`/system/audit-log?open=${newest?.id ?? ''}`);
    const drawer = page.getByRole('dialog');
    await expect(drawer).toBeVisible();
    await expect(drawer.locator('[aria-busy="true"]')).toHaveCount(0);
    expect(await page.content()).not.toContain(secret);
  } finally {
    const current = ProvidersSchema.parse(
      await (await page.request.get('/api/v1/admin/ads/providers')).json(),
    ).data.find((provider) => provider.id === adsense.id);
    await page.request.patch(providerUrl, {
      headers,
      data: { secrets: { reportingRefreshToken: null }, updatedAt: current?.updatedAt ?? '' },
    });
  }
});

const UploadSessionSchema = z.object({ data: z.object({ id: z.string() }) });
const SignedUrlsSchema = z.object({
  data: z.array(z.object({ url: z.string(), expiresAt: z.string() })),
});

test('a signed upload URL lives fifteen minutes at most and writes only its own file', async ({
  page,
  signInAs,
}) => {
  await signInAs({ roles: ['super-admin'] });
  const headers = { origin: ADMIN_TEST_ORIGIN, 'x-csrf-token': await csrfToken(page) };
  const created = await page.request.post('/api/v1/admin/upload-sessions', {
    headers,
    data: {
      purpose: 'MEDIA',
      kind: 'SINGLE_FILE',
      fileName: 'signed-url-check.png',
      mimeType: 'image/png',
      sizeBytes: 1_000,
    },
  });
  expect(created.status()).toBe(201);
  const sessionId = UploadSessionSchema.parse(await created.json()).data.id;
  try {
    const signed = await page.request.post(`/api/v1/admin/upload-sessions/${sessionId}/parts`, {
      headers,
      data: { partNumbers: [1] },
    });
    expect(signed.status()).toBe(200);
    const [part] = SignedUrlsSchema.parse(await signed.json()).data;
    if (part === undefined) {
      throw new Error('No signed URL came back.');
    }
    const lifetimeMs = new Date(part.expiresAt).getTime() - Date.now();
    expect(lifetimeMs).toBeGreaterThan(0);
    // DEFAULT_SIGNED_URL_SECONDS in packages/storage (kyp/backend/storage.md).
    expect(lifetimeMs).toBeLessThanOrEqual(15 * 60_000);

    // The same signature on another key, or to read the file, is refused by storage.
    const url = new URL(part.url);
    const otherKey = new URL(url);
    otherKey.pathname = url.pathname.replace(/[^/]+$/, 'somewhere-else.png');
    const moved = await page.request.put(otherKey.toString(), { data: Buffer.alloc(10) });
    expect(moved.status()).toBe(403);
    const read = await page.request.get(url.toString());
    expect(read.status()).toBe(403);
  } finally {
    await page.request.delete(`/api/v1/admin/upload-sessions/${sessionId}`, { headers });
  }
});

/** The keys the panel may keep in the browser: UI preferences only (kyp/adminpanel/security.md section 5). */
const UI_PREFERENCE_KEYS = ['zappyo:admin-theme:v1', 'zappyo:admin-sidebar:v1'];

test('browser storage holds only the theme and the sidebar, and no cookie is readable', async ({
  page,
  signInAs,
}) => {
  const admin = await signInAs({ roles: ['super-admin'] });
  for (const route of ['/', '/games', '/account', '/system/admin-users', '/media', '/analytics']) {
    await page.goto(route);
    await settled(page);
  }
  await page.getByRole('button', { name: /^Switch to (light|dark) theme$/ }).click();
  await page.getByRole('button', { name: 'Toggle menu' }).click();

  const stored = await page.evaluate(async () => ({
    local: Object.fromEntries(Object.entries(localStorage)),
    session: Object.fromEntries(Object.entries(sessionStorage)),
    cookie: document.cookie,
    databases: 'databases' in indexedDB ? (await indexedDB.databases()).length : 0,
  }));
  expect(Object.keys(stored.local).every((key) => UI_PREFERENCE_KEYS.includes(key))).toBe(true);
  expect(Object.keys(stored.local).length).toBeGreaterThan(0);
  expect(stored.session).toEqual({});
  expect(stored.cookie).toBe('');
  expect(stored.databases).toBe(0);
  const everything = JSON.stringify(stored);
  expect(everything).not.toContain(admin.email);
  expect(everything).not.toContain(await csrfToken(page));
});

test('the panel serves no source maps and its scripts point to none', async ({
  page,
  signInAs,
}) => {
  await signInAs({ roles: ['super-admin'] });
  const scripts: string[] = [];
  page.on('response', (response) => {
    if (response.request().resourceType() === 'script') {
      scripts.push(response.url());
    }
  });
  await page.goto('/games');
  await settled(page);
  expect(scripts.length).toBeGreaterThan(0);
  for (const script of scripts) {
    const body = await (await page.request.get(script)).text();
    expect(body, script).not.toMatch(/sourceMappingURL=/);
    expect((await page.request.get(`${script}.map`)).status(), script).toBe(404);
  }
});
