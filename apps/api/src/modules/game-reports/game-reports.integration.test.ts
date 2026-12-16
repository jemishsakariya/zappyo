/**
 * P6-BE-14: game reports against a real database and Redis: only public games can be reported, a copyright
 * report is urgent and emails staff, the build the visitor played is kept only when it is the game's,
 * and staff see how many open reports the same game has.
 */
import { randomBytes, randomUUID } from 'node:crypto';

import {
  AdminGameReportListItemSchema,
  AdminGameReportSchema,
  dataOf,
  ErrorBodySchema,
  listOf,
  SUPER_ADMIN_ROLE_KEY,
  type AdminGameReport,
} from '@zappyo/validation';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { BOT_CHECK_TEST_TOKEN } from '#src/common/bot-check/index.js';
import { recipientHash } from '#src/common/email/index.js';
import { DEFAULT_RATE_LIMITS } from '#src/common/rate-limit/buckets.js';
import { buildTestApp, type TestApp } from '#test/helpers/build-test-app.js';
import { createReadyGame, type CreatedReadyGame } from '#test/helpers/factories/index.js';
import { loginAsAdmin, type SignedInAdmin } from '#test/helpers/login-as-admin.js';
import { WEB_ORIGIN_HEADER } from '#test/helpers/player-requests.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';

const database = useTestDatabase();
const redis = useTestRedis();

const STAFF = 'staff.reports@example.test';
const MISSING_ID = '0193e1c4-0000-7000-8000-000000000000';
const ROOMY_LIMITS = {
  ...DEFAULT_RATE_LIMITS,
  'game-report': { limit: 10_000, windowSeconds: 3_600, failClosed: true },
};
const DetailBody = dataOf(AdminGameReportSchema);
const ListBody = listOf(AdminGameReportListItemSchema);
const SettingsGroupBody = dataOf(
  z.object({ updatedAt: z.string().nullable(), values: z.record(z.string(), z.unknown()) }),
);

let testApp: TestApp;
let admin: SignedInAdmin;

beforeAll(async () => {
  testApp = await buildTestApp({ database: database.client, redis, rateLimits: ROOMY_LIMITS });
  admin = await loginAsAdmin(database.client, { roleKeys: [SUPER_ADMIN_ROLE_KEY] });
  const current = await testApp.app.inject({
    url: '/v1/admin/settings/email',
    cookies: admin.cookies,
  });
  const { updatedAt, values } = SettingsGroupBody.parse(current.json()).data;
  const saved = await testApp.app.inject({
    method: 'PUT',
    url: '/v1/admin/settings/email',
    cookies: admin.cookies,
    headers: admin.writeHeaders,
    payload: { values: { ...values, staffNotificationAddresses: [STAFF] }, updatedAt },
  });
  expect(saved.statusCode, saved.body).toBe(200);
});

beforeEach(() => {
  testApp.emails.length = 0;
});

afterAll(async () => {
  await testApp.close();
});

interface TestGame extends CreatedReadyGame {
  buildId: string;
}

/** A game with a ready build; published unless `published` is false. */
async function createGame({ published = true } = {}): Promise<TestGame> {
  const category = await database.client.category.create({
    data: { slug: `reports-${randomBytes(4).toString('hex')}`, name: 'Arcade' },
  });
  const game = await createReadyGame(database.client, {
    adminUserId: admin.adminUserId,
    categoryId: category.id,
    title: 'Space <Race>',
  });
  if (published) {
    await database.client.game.update({
      where: { id: game.id },
      data: { status: 'PUBLISHED', publishedAt: new Date() },
    });
  }
  const { activeBuildId } = await database.client.game.findUniqueOrThrow({
    where: { id: game.id },
    select: { activeBuildId: true },
  });
  return { ...game, buildId: activeBuildId ?? '' };
}

function report(slug: string, payload: object, app = testApp) {
  return app.app.inject({
    method: 'POST',
    url: `/v1/games/${slug}/reports`,
    headers: {
      ...WEB_ORIGIN_HEADER,
      'idempotency-key': randomUUID(),
      'user-agent': 'ReportTest/1.0',
    },
    payload: { botCheckToken: BOT_CHECK_TEST_TOKEN, ...payload },
  });
}

async function reportsOf(gameId: string) {
  return database.client.gameReport.findMany({ where: { gameId }, orderBy: { createdAt: 'asc' } });
}

function adminRequest(method: 'GET' | 'PATCH', url: string, payload?: object, as = admin) {
  return testApp.app.inject({
    method,
    url,
    cookies: as.cookies,
    headers: method === 'GET' ? {} : as.writeHeaders,
    ...(payload === undefined ? {} : { payload }),
  });
}

async function detail(id: string): Promise<AdminGameReport> {
  const response = await adminRequest('GET', `/v1/admin/game-reports/${id}`);
  expect(response.statusCode, response.body).toBe(200);
  return DetailBody.parse(response.json()).data;
}

describe('POST /v1/games/{slug}/reports', () => {
  it('stores a report with the build, page and window size, at normal priority and with no email', async () => {
    const game = await createGame();
    const response = await report(game.slug, {
      reason: 'NOT_LOADING',
      message: 'Black screen after the logo.',
      buildId: game.buildId,
      pageUrl: `https://zappyo.test/games/${game.slug}`,
      viewport: '1280x720',
    });
    expect(response.statusCode, response.body).toBe(201);
    expect(response.json()).toEqual({ data: { sent: true } });

    const [row] = await reportsOf(game.id);
    expect(row).toMatchObject({
      reason: 'NOT_LOADING',
      priority: 'NORMAL',
      status: 'NEW',
      buildId: game.buildId,
      viewport: '1280x720',
      reporterEmail: null,
      userAgent: 'ReportTest/1.0',
    });
    expect(row?.ipHash).toMatch(/^[0-9a-f]{64}$/);
    expect(testApp.emails).toHaveLength(0);
  });

  it('makes a copyright report urgent and emails every staff address, replying to the reporter', async () => {
    const game = await createGame();
    const response = await report(game.slug, {
      reason: 'COPYRIGHT',
      message: 'This is my game.',
      reporterEmail: 'owner@example.test',
    });
    expect(response.statusCode, response.body).toBe(201);

    const [row] = await reportsOf(game.id);
    expect(row?.priority).toBe('HIGH');
    expect(testApp.emails).toHaveLength(1);
    const [email] = testApp.emails;
    expect(email).toMatchObject({
      template: 'staff-copyright-report',
      to: STAFF,
      replyTo: 'owner@example.test',
      dedupeKey: `game-report:${row?.id ?? ''}:${recipientHash(STAFF)}`,
    });
    if (email?.template === 'staff-copyright-report') {
      expect(email.variables.gameTitle).toBe('Space <Race>');
      expect(email.variables.reportUrl).toContain(`/inbox/game-reports?open=${row?.id ?? ''}`);
    }
  });

  it('drops a build that is not the game’s, and keeps an empty reporter email as none', async () => {
    const game = await createGame();
    const other = await createGame();
    const response = await report(game.slug, {
      reason: 'BROKEN_CONTROLS',
      buildId: other.buildId,
      reporterEmail: '',
    });
    expect(response.statusCode, response.body).toBe(201);
    const [row] = await reportsOf(game.id);
    expect(row).toMatchObject({ buildId: null, reporterEmail: null, message: '' });
  });

  it('answers 404 for a game the public cannot see, and 400 for an unknown reason', async () => {
    const draft = await createGame({ published: false });
    expect((await report(draft.slug, { reason: 'OTHER' })).statusCode).toBe(404);
    expect((await report('no-such-game', { reason: 'OTHER' })).statusCode).toBe(404);
    expect(await reportsOf(draft.id)).toEqual([]);

    const game = await createGame();
    const unknown = await report(game.slug, { reason: 'TOO_HARD' });
    expect(unknown.statusCode).toBe(400);
    const badViewport = await report(game.slug, { reason: 'OTHER', viewport: 'wide' });
    expect(badViewport.statusCode).toBe(400);
  });

  it('needs a bot-check token that passes', async () => {
    const game = await createGame();
    const response = await report(game.slug, { reason: 'OTHER', botCheckToken: 'wrong' });
    expect(response.statusCode).toBe(403);
    expect(ErrorBodySchema.parse(response.json()).error.code).toBe('BOT_CHECK_FAILED');
  });

  it('allows 10 reports an hour from one address', async () => {
    await redis.flush();
    const limited = await buildTestApp({ database: database.client, redis });
    const game = await createGame();
    for (let sent = 0; sent < 10; sent += 1) {
      expect((await report(game.slug, { reason: 'OTHER' }, limited)).statusCode).toBe(201);
    }
    expect((await report(game.slug, { reason: 'OTHER' }, limited)).statusCode).toBe(429);
    await limited.close();
    await redis.flush();
  });
});

describe('the game reports inbox', () => {
  it('shows how many open reports the same game has, and filters by game, reason and status', async () => {
    const game = await createGame();
    await report(game.slug, { reason: 'NOT_LOADING' });
    await report(game.slug, { reason: 'NOT_LOADING' });
    await report(game.slug, { reason: 'COPYRIGHT' });
    const [first] = await reportsOf(game.id);

    const all = await adminRequest('GET', `/v1/admin/game-reports?gameId=${game.id}&status=OPEN`);
    expect(all.statusCode, all.body).toBe(200);
    const list = ListBody.parse(all.json());
    expect(list.meta.total).toBe(3);
    expect(list.data.every((item) => item.similarOpenCount === 3)).toBe(true);
    expect(list.data[0]?.game).toMatchObject({ id: game.id, title: 'Space <Race>' });

    const byPriority = await adminRequest(
      'GET',
      `/v1/admin/game-reports?gameId=${game.id}&sort=-priority`,
    );
    expect(ListBody.parse(byPriority.json()).data[0]?.reason).toBe('COPYRIGHT');

    const copyright = await adminRequest(
      'GET',
      `/v1/admin/game-reports?gameId=${game.id}&reason=COPYRIGHT`,
    );
    expect(ListBody.parse(copyright.json()).data).toHaveLength(1);

    // Closing one report lowers the count of the others.
    const loaded = await detail(first?.id ?? '');
    const closed = await adminRequest('PATCH', `/v1/admin/game-reports/${loaded.id}`, {
      status: 'DISMISSED',
      note: 'Works for me.',
      updatedAt: loaded.updatedAt,
    });
    expect(closed.statusCode, closed.body).toBe(200);
    const after = DetailBody.parse(closed.json()).data;
    expect(after).toMatchObject({
      status: 'DISMISSED',
      similarOpenCount: 2,
      resolvedBy: { id: admin.adminUserId },
    });
    expect(after.resolvedAt).not.toBeNull();
    // The note is the reason for the status change (decision 0028 section 9).
    expect(after.events.map(({ kind, toValue, message }) => [kind, toValue, message])).toEqual([
      ['STATUS', 'DISMISSED', 'Works for me.'],
    ]);

    const open = await adminRequest('GET', `/v1/admin/game-reports?gameId=${game.id}&status=OPEN`);
    expect(ListBody.parse(open.json()).data.map((item) => item.similarOpenCount)).toEqual([2, 2]);

    // Opened again: nobody closed it any more.
    const reopened = await adminRequest('PATCH', `/v1/admin/game-reports/${loaded.id}`, {
      status: 'IN_PROGRESS',
      updatedAt: after.updatedAt,
    });
    expect(DetailBody.parse(reopened.json()).data).toMatchObject({
      resolvedBy: null,
      resolvedAt: null,
      similarOpenCount: 3,
    });
  });

  it('refuses a change based on an old read', async () => {
    const game = await createGame();
    await report(game.slug, { reason: 'MISLEADING' });
    const [row] = await reportsOf(game.id);
    const loaded = await detail(row?.id ?? '');
    await adminRequest('PATCH', `/v1/admin/game-reports/${loaded.id}`, {
      priority: 'LOW',
      updatedAt: loaded.updatedAt,
    });
    const stale = await adminRequest('PATCH', `/v1/admin/game-reports/${loaded.id}`, {
      priority: 'HIGH',
      updatedAt: loaded.updatedAt,
    });
    expect(stale.statusCode).toBe(409);
    expect(ErrorBodySchema.parse(stale.json()).error.code).toBe('STALE_UPDATE');
  });

  it('needs reports.manage, and answers 404 for a report that does not exist', async () => {
    const game = await createGame();
    await report(game.slug, { reason: 'OTHER' });
    const [row] = await reportsOf(game.id);
    const id = row?.id ?? '';

    const contactOnly = await loginAsAdmin(database.client, { permissions: ['contact.manage'] });
    for (const url of ['/v1/admin/game-reports', `/v1/admin/game-reports/${id}`]) {
      expect((await adminRequest('GET', url, undefined, contactOnly)).statusCode).toBe(403);
    }
    const patch = await adminRequest(
      'PATCH',
      `/v1/admin/game-reports/${id}`,
      { note: 'Mine.', updatedAt: new Date().toISOString() },
      contactOnly,
    );
    expect(patch.statusCode).toBe(403);

    expect((await adminRequest('GET', `/v1/admin/game-reports/${MISSING_ID}`)).statusCode).toBe(
      404,
    );
  });
});
