/**
 * P4-BE-05: the SEO reports against a real database — a link to an unpublished game is reported and goes
 * once the game is published; links to missing pages, own-site full addresses, redirected paths, outside
 * links and FAQ answers; missing metadata found and cleared; a second build gives the same rows; the
 * status, filters, the "check again" job, the permission and the internal route's secret.
 */
import { randomBytes } from 'node:crypto';

import {
  AdminPageSchema,
  dataOf,
  listOf,
  SeoReportItemSchema,
  SeoReportsBuildResultSchema,
  SeoReportStatusSchema,
  SUPER_ADMIN_ROLE_KEY,
  type AdminPage,
  type SeoReportItem,
} from '@zappyo/validation';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';

import {
  buildTestApp,
  TEST_INTERNAL_SECRET,
  TEST_WEB_ORIGIN,
  type TestApp,
} from '#test/helpers/build-test-app.js';
import { createReadyGame } from '#test/helpers/factories/index.js';
import { loginAsAdmin, type SignedInAdmin } from '#test/helpers/login-as-admin.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';

const database = useTestDatabase();
const redis = useTestRedis();
const STORAGE_ENV = inject('storageEnv');

const ReportBody = listOf(SeoReportItemSchema);
const StatusBody = dataOf(SeoReportStatusSchema);
const PageBody = dataOf(AdminPageSchema);

let testApp: TestApp;
let admin: SignedInAdmin;

beforeAll(async () => {
  testApp = await buildTestApp({ database: database.client, redis, environment: STORAGE_ENV });
  admin = await loginAsAdmin(database.client, { roleKeys: [SUPER_ADMIN_ROLE_KEY] });
});

beforeEach(() => {
  testApp.jobs.length = 0;
});

afterAll(async () => {
  await testApp.close();
});

function unique(): string {
  return randomBytes(5).toString('hex');
}

function send(
  method: 'GET' | 'POST' | 'PATCH',
  url: string,
  payload?: object,
  as: SignedInAdmin = admin,
) {
  return testApp.app.inject({
    method,
    url,
    cookies: as.cookies,
    ...(method === 'GET' ? {} : { headers: as.writeHeaders }),
    ...(payload === undefined ? {} : { payload }),
  });
}

function ok(response: Awaited<ReturnType<typeof send>>, status = 200) {
  expect(response.statusCode, response.body).toBe(status);
  return response;
}

async function build(): Promise<{ missingMetadata: number; brokenLinks: number }> {
  const response = await testApp.app.inject({
    method: 'POST',
    url: '/internal/seo/reports/build',
    headers: { 'x-internal-secret': TEST_INTERNAL_SECRET },
  });
  expect(response.statusCode, response.body).toBe(200);
  return dataOf(SeoReportsBuildResultSchema).parse(response.json()).data;
}

async function report(
  name: 'missing-metadata' | 'broken-links',
  query = '',
): Promise<SeoReportItem[]> {
  const response = ok(await send('GET', `/v1/admin/seo/reports/${name}?pageSize=100${query}`));
  return ReportBody.parse(response.json()).data;
}

async function rowsFor(name: 'missing-metadata' | 'broken-links', entityId: string) {
  return (await report(name)).filter((row) => row.entityId === entityId);
}

async function createPublishedPage(contentHtml: string, title = `Page ${unique()}`) {
  const created = PageBody.parse(
    ok(await send('POST', '/v1/admin/pages', { title, contentHtml }), 201).json(),
  ).data;
  return publishPage(created);
}

async function publishPage(page: AdminPage): Promise<AdminPage> {
  const response = ok(
    await send('POST', `/v1/admin/pages/${page.id}/publish`, { updatedAt: page.updatedAt }),
  );
  return PageBody.parse(response.json()).data;
}

async function createDraftGame() {
  const category = await database.client.category.create({
    data: { slug: `reports-${unique()}`, name: `Reports ${unique()}` },
  });
  return createReadyGame(database.client, {
    adminUserId: admin.adminUserId,
    categoryId: category.id,
  });
}

describe('the broken-links report', () => {
  it('reports a link to an unpublished game, and clears it once the game is published', async () => {
    const game = await createDraftGame();
    const page = await createPublishedPage(
      `<p>Try <a href="/games/${game.slug}">this game</a>.</p>`,
    );
    await build();
    expect(await rowsFor('broken-links', page.id)).toEqual([
      expect.objectContaining({
        reportType: 'BROKEN_LINK',
        entityType: 'CONTENT_PAGE',
        name: page.title,
        field: 'contentHtml',
        problem: 'UNPUBLISHED',
        linkPath: `/games/${game.slug}`,
      }),
    ]);

    ok(await send('POST', `/v1/admin/games/${game.id}/publish`));
    await build();
    expect(await rowsFor('broken-links', page.id)).toEqual([]);
  });

  it('reads own-site full addresses, skips outside links and redirected paths', async () => {
    const moved = `/games/moved-${unique()}`;
    await database.client.urlRedirect.create({ data: { fromPath: moved, toPath: '/games' } });
    const gone = `/games/gone-${unique()}`;
    const page = await createPublishedPage(
      [
        `<p><a href="${TEST_WEB_ORIGIN}${gone}?ref=1">gone</a></p>`,
        `<p><a href="${moved}">moved</a> <a href="https://example.com/games/x">outside</a></p>`,
        '<p><a href="/games">all games</a> <a href="/new-games/">new</a></p>',
      ].join(''),
    );
    await build();
    expect(
      (await rowsFor('broken-links', page.id)).map((row) => [row.problem, row.linkPath]),
    ).toEqual([['NOT_FOUND', gone]]);
  });

  it('checks FAQ answers and names the FAQ group of a site FAQ', async () => {
    const title = `Help ${unique()}`;
    const group = await database.client.faqGroup.create({
      data: { scope: 'GLOBAL', title, sortOrder: 0 },
    });
    const missing = `/collection/nothing-${unique()}`;
    const faq = await database.client.faq.create({
      data: {
        groupId: group.id,
        question: 'Where?',
        answerHtml: `<p>See <a href="${missing}">here</a>.</p>`,
        sortOrder: 0,
      },
    });
    await build();
    expect(await rowsFor('broken-links', group.id)).toEqual([
      expect.objectContaining({
        entityType: 'STATIC_ROUTE',
        name: title,
        field: `faq:${faq.id}`,
        problem: 'NOT_FOUND',
        linkPath: missing,
      }),
    ]);
  });

  it('gives the same rows when built twice, and keeps the latest run only', async () => {
    const page = await createPublishedPage(`<p><a href="/games/none-${unique()}">x</a></p>`);
    const first = await build();
    const before = (await report('broken-links')).map(({ id: _id, checkedAt: _at, ...row }) => row);
    const second = await build();
    const after = (await report('broken-links')).map(({ id: _id, checkedAt: _at, ...row }) => row);
    expect(second).toEqual(first);
    expect(after).toEqual(before);
    expect(after.some((row) => row.entityId === page.id)).toBe(true);
    expect(await database.client.seoReportRun.count()).toBe(1);
  });
});

describe('the missing-metadata report', () => {
  it('reports a game with no description and a long title, and clears what is fixed', async () => {
    // Publishing needs a short description, so the test takes it away afterwards.
    const game = await createDraftGame();
    ok(await send('POST', `/v1/admin/games/${game.id}/publish`));
    await database.client.game.update({
      where: { id: game.id },
      data: {
        shortDescription: '',
        title: `A very long game title that search results will cut ${unique()}`,
      },
    });
    await build();
    expect(
      (await rowsFor('missing-metadata', game.id)).map((row) => [row.field, row.problem]),
    ).toEqual([
      ['description', 'MISSING'],
      ['title', 'TOO_LONG'],
    ]);

    await database.client.game.update({
      where: { id: game.id },
      data: { title: 'Short', shortDescription: 'Race cars.' },
    });
    await build();
    expect(await rowsFor('missing-metadata', game.id)).toEqual([]);
  });

  it('reports a page with no text and no sharing image, but not a draft or a noindex page', async () => {
    const empty = await createPublishedPage('');
    const draft = PageBody.parse(
      ok(await send('POST', '/v1/admin/pages', { title: `Draft ${unique()}` }), 201).json(),
    ).data;
    const hidden = PageBody.parse(
      ok(
        await send('POST', '/v1/admin/pages', { title: `No ${unique()}`, isIndexable: false }),
        201,
      ).json(),
    ).data;
    await publishPage(hidden);
    await build();
    expect(
      (await rowsFor('missing-metadata', empty.id)).map((row) => [row.field, row.problem]),
    ).toEqual([
      ['description', 'MISSING'],
      ['socialImage', 'MISSING'],
    ]);
    expect(await rowsFor('missing-metadata', draft.id)).toEqual([]);
    expect(await rowsFor('missing-metadata', hidden.id)).toEqual([]);

    const filtered = await report('missing-metadata', '&entityType=CONTENT_PAGE&problem=MISSING');
    expect(filtered.every((row) => row.entityType === 'CONTENT_PAGE')).toBe(true);
    expect(filtered.some((row) => row.entityId === empty.id)).toBe(true);
    expect(await report('missing-metadata', '&entityType=TAG&problem=TOO_LONG')).toEqual([]);
  });
});

describe('status and checking again', () => {
  it('tells when the reports were built and how many rows each has', async () => {
    const result = await build();
    const status = StatusBody.parse(
      ok(await send('GET', '/v1/admin/seo/reports/status')).json(),
    ).data;
    expect(status.missingMetadataCount).toBe(result.missingMetadata);
    expect(status.brokenLinkCount).toBe(result.brokenLinks);
    const run = await database.client.seoReportRun.findFirstOrThrow();
    expect(status.lastCheckedAt).toBe(run.checkedAt.toISOString());
  });

  it('queues one build-seo-reports job when an admin asks', async () => {
    const response = ok(await send('POST', '/v1/admin/seo/reports/check'), 202);
    expect(response.json()).toEqual({ data: { queued: true } });
    expect(testApp.jobs).toEqual([
      { name: 'build-seo-reports', payload: {}, replaceFinished: true },
    ]);
  });

  it('needs seo.manage, and the internal route needs the secret', async () => {
    const other = await loginAsAdmin(database.client, { permissions: ['pages.manage'] });
    for (const url of [
      '/v1/admin/seo/reports/missing-metadata',
      '/v1/admin/seo/reports/broken-links',
      '/v1/admin/seo/reports/status',
    ]) {
      expect((await send('GET', url, undefined, other)).statusCode).toBe(403);
    }
    expect((await send('POST', '/v1/admin/seo/reports/check', undefined, other)).statusCode).toBe(
      403,
    );
    const manager = await loginAsAdmin(database.client, { permissions: ['seo.manage'] });
    ok(await send('GET', '/v1/admin/seo/reports/status', undefined, manager));
    const refused = await testApp.app.inject({
      method: 'POST',
      url: '/internal/seo/reports/build',
      headers: { 'x-internal-secret': 'wrong' },
    });
    expect(refused.statusCode).toBe(403);
  });
});
