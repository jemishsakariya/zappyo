/**
 * P4-BE-07: content preview tokens for CMS pages against a real database — an admin with `pages.manage` gets
 * a token (audit-logged, never the token itself); the website reads the draft with it; expired, changed,
 * other-page and other-purpose tokens, and tokens of an admin who lost the permission, are refused; answers
 * are `no-store`; maintenance mode closes the route.
 */
import { randomBytes } from 'node:crypto';

import {
  AdminPageSchema,
  ContentPreviewTokenSchema,
  dataOf,
  ErrorBodySchema,
  PreviewPageSchema,
  SettingsGroupSchema,
  SUPER_ADMIN_ROLE_KEY,
  type AdminPage,
} from '@zappyo/validation';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { buildTestApp, type TestApp } from '#test/helpers/build-test-app.js';
import { loginAsAdmin, type SignedInAdmin } from '#test/helpers/login-as-admin.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';

import { createManualClock } from '../../common/time/clock.js';

const database = useTestDatabase();
const redis = useTestRedis();
const STORAGE_ENV = inject('storageEnv');
const PageBody = dataOf(AdminPageSchema);
const TokenBody = dataOf(ContentPreviewTokenSchema);
const PreviewBody = dataOf(PreviewPageSchema);
const SettingsBody = dataOf(SettingsGroupSchema);
const clock = createManualClock(new Date());

let testApp: TestApp;
let admin: SignedInAdmin;

beforeAll(async () => {
  testApp = await buildTestApp({
    database: database.client,
    redis,
    environment: STORAGE_ENV,
    clock,
  });
  admin = await loginAsAdmin(database.client, { roleKeys: [SUPER_ADMIN_ROLE_KEY] });
});

afterAll(async () => {
  await testApp.close();
});

function send(
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  url: string,
  payload?: object,
  as = admin,
) {
  return testApp.app.inject({
    method,
    url,
    cookies: as.cookies,
    headers: method === 'GET' ? {} : as.writeHeaders,
    ...(payload === undefined ? {} : { payload }),
  });
}

function preview(pageId: string, token: string) {
  return testApp.app.inject({
    method: 'GET',
    url: `/v1/preview/pages/${pageId}?token=${encodeURIComponent(token)}`,
  });
}

function ok(response: Awaited<ReturnType<typeof send>>, status = 200) {
  expect(response.statusCode, response.body).toBe(status);
  return response;
}

function errorCode(response: Awaited<ReturnType<typeof send>>): string {
  return ErrorBodySchema.parse(response.json()).error.code;
}

async function createPage(as = admin): Promise<AdminPage> {
  const response = ok(
    await send(
      'POST',
      '/v1/admin/pages',
      { title: `Draft ${randomBytes(5).toString('hex')}`, contentHtml: '<p>Not yet</p>' },
      as,
    ),
    201,
  );
  return PageBody.parse(response.json()).data;
}

async function tokenFor(page: AdminPage, as = admin): Promise<string> {
  const response = ok(await send('POST', `/v1/admin/pages/${page.id}/preview-token`, {}, as));
  expect(response.headers['cache-control']).toBe('no-store');
  return TokenBody.parse(response.json()).data.token;
}

describe('issuing a preview token', () => {
  it('answers a token that lasts 15 minutes and logs who asked, without the token', async () => {
    const page = await createPage();
    const response = ok(await send('POST', `/v1/admin/pages/${page.id}/preview-token`, {}));
    const { token, expiresAt } = TokenBody.parse(response.json()).data;
    expect(new Date(expiresAt).getTime()).toBe(clock.now().getTime() + 15 * 60 * 1000);
    const logged = await database.client.auditLog.findFirst({
      where: { action: 'pages.preview_issued', entityId: page.id },
    });
    expect(logged?.adminUserId).toBe(admin.adminUserId);
    expect(JSON.stringify(logged)).not.toContain(token);
  });

  it('needs pages.manage and an existing page', async () => {
    const page = await createPage();
    const other = await loginAsAdmin(database.client, { permissions: ['games.edit'] });
    const refused = await send('POST', `/v1/admin/pages/${page.id}/preview-token`, {}, other);
    expect(refused.statusCode).toBe(403);
    const missing = await send(
      'POST',
      '/v1/admin/pages/01a279cd-0000-7000-8000-000000000999/preview-token',
      {},
    );
    expect(missing.statusCode).toBe(404);
  });
});

describe('reading a draft with the token', () => {
  it('answers the draft as it is now, never cached', async () => {
    const page = await createPage();
    const token = await tokenFor(page);
    const response = ok(await preview(page.id, token));
    expect(response.headers['cache-control']).toBe('no-store');
    const body = PreviewBody.parse(response.json()).data;
    expect(body).toMatchObject({
      slug: page.slug,
      status: 'DRAFT',
      publishedAt: null,
      contentHtml: '<p>Not yet</p>',
    });
    expect(body.seo.canonicalPath).toBe(`/${page.slug}`);
    // The public route still refuses the draft.
    const publicAnswer = await testApp.app.inject({
      method: 'GET',
      url: `/v1/pages/${page.slug}`,
    });
    expect(publicAnswer.statusCode).toBe(404);

    // An edit shows at once with the same token.
    ok(
      await send('PATCH', `/v1/admin/pages/${page.id}`, {
        contentHtml: '<p>Changed</p>',
        updatedAt: page.updatedAt,
      }),
    );
    const again = PreviewBody.parse(ok(await preview(page.id, token)).json()).data;
    expect(again.contentHtml).toBe('<p>Changed</p>');
  });

  it('refuses a token for another page, a changed token and a missing one', async () => {
    const page = await createPage();
    const other = await createPage();
    const token = await tokenFor(page);

    const wrongPage = await preview(other.id, token);
    expect(wrongPage.statusCode).toBe(403);
    expect(errorCode(wrongPage)).toBe('FORBIDDEN');
    expect(wrongPage.headers['cache-control']).toBe('no-store');

    const [payload = '', signature = ''] = token.split('.');
    const changed = Buffer.from(
      Buffer.from(payload, 'base64url').toString().replace(page.id, other.id),
    ).toString('base64url');
    expect((await preview(other.id, `${changed}.${signature}`)).statusCode).toBe(403);
    // Swap the signature's first character for a different one (never the same, which would still match).
    const swapped = signature.startsWith('x') ? 'y' : 'x';
    expect((await preview(page.id, `${payload}.${swapped}${signature.slice(1)}`)).statusCode).toBe(
      403,
    );
    expect((await preview(page.id, 'not-a-token')).statusCode).toBe(403);
    const noToken = await testApp.app.inject({
      method: 'GET',
      url: `/v1/preview/pages/${page.id}`,
    });
    expect(noToken.statusCode).toBe(400);
  });

  it('refuses a token once it expires', async () => {
    const page = await createPage();
    const token = await tokenFor(page);
    clock.advance(14 * 60 * 1000);
    ok(await preview(page.id, token));
    clock.advance(2 * 60 * 1000);
    expect((await preview(page.id, token)).statusCode).toBe(403);
  });

  it('refuses the token of an admin who no longer may manage pages', async () => {
    const editor = await loginAsAdmin(database.client, { permissions: ['pages.manage'] });
    const page = await createPage(editor);
    const token = await tokenFor(page, editor);
    ok(await preview(page.id, token));
    await database.client.adminUser.update({
      where: { id: editor.adminUserId },
      data: { isActive: false },
    });
    expect((await preview(page.id, token)).statusCode).toBe(403);
  });

  it('answers 404 once the page is deleted', async () => {
    const page = await createPage();
    const token = await tokenFor(page);
    ok(await send('DELETE', `/v1/admin/pages/${page.id}`), 204);
    expect((await preview(page.id, token)).statusCode).toBe(404);
  });
});

describe('maintenance mode', () => {
  it('closes the preview route', async () => {
    const page = await createPage();
    const token = await tokenFor(page);
    const current = SettingsBody.parse(
      ok(await send('GET', '/v1/admin/settings/maintenance')).json(),
    ).data;
    ok(
      await send('PUT', '/v1/admin/settings/maintenance', {
        updatedAt: current.updatedAt,
        values: { ...current.values, isEnabled: true },
      }),
    );
    expect((await preview(page.id, token)).statusCode).toBe(503);
    const saved = SettingsBody.parse(
      ok(await send('GET', '/v1/admin/settings/maintenance')).json(),
    ).data;
    ok(
      await send('PUT', '/v1/admin/settings/maintenance', {
        updatedAt: saved.updatedAt,
        values: { ...saved.values, isEnabled: false },
      }),
    );
  });
});
