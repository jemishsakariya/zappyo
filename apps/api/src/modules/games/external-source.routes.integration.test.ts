/**
 * P2-BE-22: the external game URL (Method C) against a real database and a local HTTPS site that stands in
 * for the other site. The site's name resolves to 127.0.0.1 through the test resolver; every other private
 * address stays refused, so the redirect tests see the production rules.
 */
import { randomBytes } from 'node:crypto';
import type { ServerResponse } from 'node:http';

import {
  AdminGameSchema,
  dataOf,
  ErrorBodySchema,
  ExternalRecheckResultSchema,
  ExternalSourceSchema,
  PublishCheckSchema,
  QueuedExternalChecksSchema,
  listOf,
  AdminGameListItemSchema,
  SUPER_ADMIN_ROLE_KEY,
  type GameStatus,
  type IntegrationMethod,
} from '@zappyo/validation';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { recipientHash } from '../../common/email/index.js';
import { createManualClock } from '../../common/time/clock.js';
import { INTERNAL_SECRET_HEADER } from '../../common/http/internal-caller.js';
import {
  buildTestApp,
  TEST_INTERNAL_SECRET,
  TEST_WEB_ORIGIN,
  type TestApp,
} from '#test/helpers/build-test-app.js';
import { startLocalHttpsSite, type LocalHttpsSite } from '#test/helpers/local-https-site.js';
import { loginAsAdmin, type SignedInAdmin } from '#test/helpers/login-as-admin.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';

const database = useTestDatabase();
const redis = useTestRedis();
const UNKNOWN_ID = '0190f0f0-0000-7000-8000-00000000000c';

const SourceBody = dataOf(ExternalSourceSchema);
const CheckBody = dataOf(PublishCheckSchema);
const RecheckBody = dataOf(ExternalRecheckResultSchema);
const QueuedBody = dataOf(QueuedExternalChecksSchema);
const SettingsGroupBody = dataOf(
  z.object({ updatedAt: z.string().nullable(), values: z.record(z.string(), z.unknown()) }),
);

/** What the local site answers on each path. A test can change a path's answer with `answers.set`. */
type Answer = (response: ServerResponse) => void;

function html(headers: Record<string, string> = {}): Answer {
  return (response) => {
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', ...headers });
    response.end('<!doctype html><title>Game</title>');
  };
}

function redirectTo(location: string, status = 302): Answer {
  return (response) => {
    response.writeHead(status, { location });
    response.end();
  };
}

function status(code: number, contentType = 'text/html'): Answer {
  return (response) => {
    response.writeHead(code, { 'content-type': contentType });
    response.end('{}');
  };
}

const answers = new Map<string, Answer>([
  ['/ok', html()],
  ['/ok-2', html()],
  ['/allows-us', html({ 'content-security-policy': `frame-ancestors ${TEST_WEB_ORIGIN}` })],
  ['/deny', html({ 'x-frame-options': 'DENY' })],
  ['/same-origin', html({ 'x-frame-options': 'SAMEORIGIN' })],
  ['/fa-none', html({ 'content-security-policy': "frame-ancestors 'none'" })],
  ['/fa-partner', html({ 'content-security-policy': 'frame-ancestors https://partner.example' })],
  ['/json', status(200, 'application/json')],
  ['/missing', status(404)],
  ['/busy', status(503)],
  ['/no-content', status(204)],
  ['/slow', () => undefined],
  ['/redirect-ok', redirectTo('/ok', 301)],
  ['/redirect-internal', redirectTo('https://internal.games.test/admin')],
  ['/redirect-metadata', redirectTo('https://metadata.games.test/latest/meta-data/')],
  ['/redirect-ipv6-loopback', redirectTo('https://loopback6.games.test/')],
  ['/redirect-ip', redirectTo('https://127.0.0.2/')],
  ['/redirect-http', redirectTo('http://games.test/ok')],
  ['/redirect-other', redirectTo('https://other.example/game')],
  ['/redirect-loop', redirectTo('/redirect-loop')],
]);

const clock = createManualClock(new Date());
let site: LocalHttpsSite;
let testApp: TestApp;
let admin: SignedInAdmin;

beforeAll(async () => {
  site = await startLocalHttpsSite(
    (request, response) => {
      const path = new URL(request.url ?? '/', 'https://games.test').pathname;
      (answers.get(path) ?? status(404))(response);
    },
    { timeoutMs: 1_000 },
  );
  testApp = await buildTestApp({
    database: database.client,
    redis,
    clock,
    externalFetch: site.fetchOptions,
  });
  admin = await loginAsAdmin(database.client, { roleKeys: [SUPER_ADMIN_ROLE_KEY] });
  const current = await testApp.app.inject({
    url: '/v1/admin/settings/games',
    cookies: admin.cookies,
  });
  expect(current.statusCode, current.body).toBe(200);
  const { updatedAt, values } = SettingsGroupBody.parse(current.json()).data;
  const saved = await testApp.app.inject({
    method: 'PUT',
    url: '/v1/admin/settings/games',
    cookies: admin.cookies,
    headers: admin.writeHeaders,
    payload: { values: { ...values, trustedExternalDomains: ['Games.test'] }, updatedAt },
  });
  expect(saved.statusCode, saved.body).toBe(200);
});

afterAll(async () => {
  await testApp.close();
  await site.close();
});

function unique(): string {
  return randomBytes(5).toString('hex');
}

/** Sends the address with the game's current version (`updatedAt`), unless the test gives another. */
async function putSource(gameId: string, externalUrl: string, actor = admin, updatedAt?: string) {
  const loaded =
    updatedAt ??
    (await database.client.game.findUnique({ where: { id: gameId } }))?.updatedAt.toISOString() ??
    new Date().toISOString();
  return testApp.app.inject({
    method: 'PUT',
    url: `/v1/admin/games/${gameId}/external-source`,
    cookies: actor.cookies,
    headers: actor.writeHeaders,
    payload: { externalUrl, updatedAt: loaded },
  });
}

async function savedSource(gameId: string, externalUrl: string) {
  const response = await putSource(gameId, externalUrl);
  expect(response.statusCode, response.body).toBe(200);
  return SourceBody.parse(response.json()).data;
}

function errorOf(response: { json: () => unknown }) {
  return ErrorBodySchema.parse(response.json()).error;
}

function internal(path: string, secret: string | null = TEST_INTERNAL_SECRET) {
  return testApp.app.inject({
    method: 'POST',
    url: path,
    headers: secret === null ? {} : { [INTERNAL_SECRET_HEADER]: secret },
  });
}

/** A published game needs an address or a build (a database check), so give one with `PUBLISHED`. */
async function createGame(
  integrationMethod: IntegrationMethod = 'EXTERNAL_URL',
  gameStatus: GameStatus = 'DRAFT',
  externalUrl: string | null = null,
) {
  return database.client.game.create({
    data: {
      gameKey: `g${unique()}`,
      slug: `game-${unique()}`,
      title: 'Sudoku',
      integrationMethod,
      status: gameStatus,
      externalUrl,
      ...(gameStatus === 'PUBLISHED' ? { publishedAt: new Date() } : {}),
    },
  });
}

/** An external game that meets every publish requirement except its URL check. */
async function createReadyExternalGame() {
  const category = await database.client.category.create({
    data: { slug: `category-${unique()}`, name: 'Puzzle' },
  });
  const game = await database.client.game.create({
    data: {
      gameKey: `g${unique()}`,
      slug: `game-${unique()}`,
      title: 'Sudoku Classic',
      integrationMethod: 'EXTERNAL_URL',
      shortDescription: 'Fill the grid.',
      longDescriptionHtml: '<p>Fill the grid with numbers.</p>',
      primaryCategoryId: category.id,
      licenseInfo: 'Embedding allowed by the publisher.',
      isLicenseConfirmed: true,
      supportedDevices: ['DESKTOP'],
    },
  });
  await database.client.gameCategory.create({ data: { gameId: game.id, categoryId: category.id } });
  for (const role of ['ICON', 'THUMBNAIL'] as const) {
    const asset = await database.client.mediaAsset.create({
      data: {
        kind: 'IMAGE',
        status: 'READY',
        storagePrefix: `media/${unique()}/`,
        originalFileName: 'image.png',
        mimeType: 'image/png',
        sizeBytes: 100n,
        checksumSha256: '0'.repeat(64),
      },
    });
    await database.client.gameMedia.create({
      data: { gameId: game.id, mediaAssetId: asset.id, role },
    });
  }
  await database.client.gameRuntimeConfig.create({ data: { gameId: game.id } });
  return game;
}

async function missingOf(gameId: string) {
  const response = await testApp.app.inject({
    url: `/v1/admin/games/${gameId}/publish-check`,
    cookies: admin.cookies,
  });
  expect(response.statusCode, response.body).toBe(200);
  return CheckBody.parse(response.json()).data.missing;
}

async function gameRow(gameId: string) {
  return database.client.game.findUniqueOrThrow({ where: { id: gameId } });
}

async function auditsOf(gameId: string, action: string) {
  return database.client.auditLog.findMany({
    where: { entityId: gameId, action },
    orderBy: { createdAt: 'asc' },
  });
}

describe('PUT /v1/admin/games/:gameId/external-source', () => {
  it('saves VALID for a 200 HTML page with no embedding restriction', async () => {
    const game = await createGame();
    const before = site.received.length;
    const source = await savedSource(game.id, site.url('/ok'));
    expect(source).toEqual({
      externalUrl: 'https://games.test/ok',
      externalCheckStatus: 'VALID',
      externalCheckReason: null,
      externalCheckedAt: clock.now().toISOString(),
      failure: null,
      updatedAt: clock.now().toISOString(),
    });
    // One request, with a generic client name and nothing about who runs the check.
    expect(site.received.length).toBe(before + 1);
    expect(site.received.at(-1)?.['user-agent']).toBe('ZappyoEmbedCheck/1.0');
    expect(site.received.at(-1)?.cookie).toBeUndefined();

    const row = await gameRow(game.id);
    expect(row.externalCheckStatus).toBe('VALID');
    expect(row.updatedAt.getTime()).toBe(clock.now().getTime());
    const [entry] = await auditsOf(game.id, 'games.external_source_updated');
    expect(entry?.adminUserId).toBe(admin.adminUserId);
    expect(entry?.details).toMatchObject({
      before: { externalUrl: null, externalCheckStatus: null },
      after: { externalUrl: 'https://games.test/ok', externalCheckStatus: 'VALID' },
    });
  });

  it('refuses a check sent from an older version of the game, and changes nothing', async () => {
    const game = await createGame();
    const loaded = game.updatedAt.toISOString();
    await savedSource(game.id, site.url('/ok'));
    const before = site.received.length;
    const stale = await putSource(game.id, site.url('/ok-2'), admin, loaded);
    expect(stale.statusCode, stale.body).toBe(409);
    expect(errorOf(stale).code).toBe('STALE_UPDATE');
    expect((await gameRow(game.id)).externalUrl).toBe('https://games.test/ok');
    // The remote site is not asked at all.
    expect(site.received.length).toBe(before);
  });

  it('refuses the save when the game was changed while its address was being checked', async () => {
    const game = await createGame();
    const loaded = game.updatedAt.toISOString();
    // The site answers only after someone else has saved the game.
    answers.set('/edited-meanwhile', (response) => {
      void database.client.game
        .update({ where: { id: game.id }, data: { publisher: 'Someone Else' } })
        .then(() => {
          html()(response);
        });
    });
    const stale = await putSource(game.id, site.url('/edited-meanwhile'), admin, loaded);
    expect(stale.statusCode, stale.body).toBe(409);
    expect(errorOf(stale).code).toBe('STALE_UPDATE');
    const row = await gameRow(game.id);
    expect(row.externalUrl).toBeNull();
    expect(row.externalCheckStatus).toBeNull();
  });

  it('accepts a frame-ancestors that names our website', async () => {
    const game = await createGame();
    expect((await savedSource(game.id, site.url('/allows-us'))).externalCheckStatus).toBe('VALID');
  });

  it('gives INVALID when the page refuses to be framed', async () => {
    const game = await createGame();
    for (const path of ['/deny', '/same-origin', '/fa-none', '/fa-partner']) {
      const source = await savedSource(game.id, site.url(path));
      expect(source, path).toMatchObject({
        externalCheckStatus: 'INVALID',
        failure: 'EMBEDDING_REFUSED',
        externalCheckReason:
          'This site does not allow its games to be embedded. Ask the owner for an embeddable link.',
      });
    }
  });

  it('gives INVALID for a page that is not HTML or not found, UNREACHABLE for a busy server', async () => {
    const game = await createGame();
    expect(await savedSource(game.id, site.url('/json'))).toMatchObject({
      externalCheckStatus: 'INVALID',
      failure: 'NOT_HTML',
    });
    expect(await savedSource(game.id, site.url('/missing'))).toMatchObject({
      externalCheckStatus: 'INVALID',
      failure: 'BAD_STATUS',
      externalCheckReason: 'The page answered 404 instead of 200.',
    });
    expect(await savedSource(game.id, site.url('/busy'))).toMatchObject({
      externalCheckStatus: 'UNREACHABLE',
      failure: 'BAD_STATUS',
    });
    // Only 200 passes, not every success status.
    expect(await savedSource(game.id, site.url('/no-content'))).toMatchObject({
      externalCheckStatus: 'INVALID',
      failure: 'BAD_STATUS',
      externalCheckReason: 'The page answered 204 instead of 200.',
    });
  });

  it('gives UNREACHABLE when the site does not answer in time', async () => {
    const game = await createGame();
    const started = Date.now();
    expect(await savedSource(game.id, site.url('/slow'))).toMatchObject({
      externalCheckStatus: 'UNREACHABLE',
      failure: 'UNREACHABLE',
      externalCheckReason: 'games.test did not answer within 1 seconds.',
    });
    expect(Date.now() - started).toBeLessThan(5_000);
  });

  it('follows a redirect to an allowed page', async () => {
    const game = await createGame();
    expect((await savedSource(game.id, site.url('/redirect-ok'))).externalCheckStatus).toBe(
      'VALID',
    );
  });

  it('refuses a redirect to a private, link-local or loopback address', async () => {
    const game = await createGame();
    for (const path of [
      '/redirect-internal',
      '/redirect-metadata',
      '/redirect-ipv6-loopback',
      '/redirect-ip',
    ]) {
      expect(await savedSource(game.id, site.url(path)), path).toMatchObject({
        externalCheckStatus: 'INVALID',
        failure: 'PRIVATE_ADDRESS',
      });
    }
  });

  it('refuses a redirect to http, to a host not on the list, and endless redirects', async () => {
    const game = await createGame();
    expect(await savedSource(game.id, site.url('/redirect-http'))).toMatchObject({
      failure: 'NOT_HTTPS',
    });
    expect(await savedSource(game.id, site.url('/redirect-other'))).toMatchObject({
      failure: 'DOMAIN_NOT_ALLOWED',
      externalCheckReason: 'other.example is not on the trusted external domains list.',
    });
    const before = site.received.length;
    expect(await savedSource(game.id, site.url('/redirect-loop'))).toMatchObject({
      externalCheckStatus: 'INVALID',
      failure: 'TOO_MANY_REDIRECTS',
    });
    // The first request and 3 redirects (the test site's limit), then it stops.
    expect(site.received.length - before).toBe(4);
  });

  it('refuses a host that is not on the trusted list without requesting it', async () => {
    const game = await createGame();
    const before = site.received.length;
    expect(await savedSource(game.id, 'https://other.example/game')).toMatchObject({
      externalCheckStatus: 'INVALID',
      failure: 'DOMAIN_NOT_ALLOWED',
    });
    expect(site.received.length).toBe(before);
  });

  it('refuses http:// and anything that is not a URL (400)', async () => {
    const game = await createGame();
    for (const externalUrl of ['http://games.test/ok', 'games.test/ok', 'javascript:alert(1)']) {
      const response = await putSource(game.id, externalUrl);
      expect(response.statusCode, externalUrl).toBe(400);
      expect(errorOf(response).code).toBe('VALIDATION_ERROR');
    }
  });

  it('needs an external game, an existing one, and games.edit', async () => {
    const uploaded = await createGame('ZIP_UPLOAD');
    const notExternal = await putSource(uploaded.id, site.url('/ok'));
    expect(notExternal.statusCode).toBe(422);
    expect(errorOf(notExternal).code).toBe('BUSINESS_RULE_FAILED');
    expect((await putSource(UNKNOWN_ID, site.url('/ok'))).statusCode).toBe(404);

    const viewer = await loginAsAdmin(database.client, { permissions: ['games.view'] });
    const game = await createGame();
    expect((await putSource(game.id, site.url('/ok'), viewer)).statusCode).toBe(403);
    expect((await gameRow(game.id)).externalUrl).toBeNull();
  });
});

describe('publishing an external game', () => {
  it('can be published only after a VALID check, and a new URL needs its own check', async () => {
    const game = await createReadyExternalGame();
    expect(await missingOf(game.id)).toEqual(['activeBuild']);

    await savedSource(game.id, site.url('/deny'));
    expect(await missingOf(game.id)).toEqual(['activeBuild']);

    await savedSource(game.id, site.url('/ok'));
    expect(await missingOf(game.id)).toEqual([]);

    // A new address replaces the old VALID: it does not cover the new one.
    await savedSource(game.id, site.url('/busy'));
    expect(await missingOf(game.id)).toEqual(['activeBuild']);

    await savedSource(game.id, site.url('/ok'));
    const published = await testApp.app.inject({
      method: 'POST',
      url: `/v1/admin/games/${game.id}/publish`,
      cookies: admin.cookies,
      headers: admin.writeHeaders,
    });
    expect(published.statusCode, published.body).toBe(200);
  });

  it('keeps the working address of a published game when a new one fails', async () => {
    const game = await createReadyExternalGame();
    await savedSource(game.id, site.url('/ok'));
    await database.client.game.update({
      where: { id: game.id },
      data: { status: 'PUBLISHED', publishedAt: new Date() },
    });
    const updatedAt = (await gameRow(game.id)).updatedAt;

    const refused = await putSource(game.id, site.url('/deny'));
    expect(refused.statusCode).toBe(422);
    const error = errorOf(refused);
    expect(error.code).toBe('EXTERNAL_URL_INVALID');
    expect(error.details).toEqual({ externalCheckStatus: 'INVALID', failure: 'EMBEDDING_REFUSED' });
    const row = await gameRow(game.id);
    expect(row.externalUrl).toBe('https://games.test/ok');
    expect(row.externalCheckStatus).toBe('VALID');
    expect(row.updatedAt).toEqual(updatedAt);

    // A new address that passes replaces it; the same address checked again saves its result.
    expect((await savedSource(game.id, site.url('/ok-2'))).externalCheckStatus).toBe('VALID');
    answers.set('/ok-2', status(503));
    try {
      expect(await savedSource(game.id, site.url('/ok-2'))).toMatchObject({
        externalCheckStatus: 'UNREACHABLE',
      });
    } finally {
      answers.set('/ok-2', html());
    }
    expect((await gameRow(game.id)).status).toBe('PUBLISHED');
  });
});

describe('the daily recheck (internal routes)', () => {
  it('answers only callers with the internal secret', async () => {
    const game = await createGame();
    for (const path of [
      '/internal/external-url-checks',
      `/internal/external-url-checks/${game.id}`,
    ]) {
      expect((await internal(path, null)).statusCode, path).toBe(403);
      expect((await internal(path, 'wrong-secret')).statusCode, path).toBe(403);
    }
    // The secret is checked before the id.
    expect((await internal('/internal/external-url-checks/not-an-id', null)).statusCode).toBe(403);
    expect((await internal('/internal/external-url-checks/not-an-id')).statusCode).toBe(400);
  });

  it('queues one check a day for each published external game with an address', async () => {
    const published = await createGame('EXTERNAL_URL', 'PUBLISHED', site.url('/ok'));
    const withoutAddress = await createGame('EXTERNAL_URL', 'HIDDEN');
    const draft = await createGame('EXTERNAL_URL', 'DRAFT', site.url('/ok'));
    // An uploaded game never uses an address, even one left in the column.
    const uploaded = await createGame('ZIP_UPLOAD', 'PUBLISHED', site.url('/ok'));
    const binned = await createGame('EXTERNAL_URL', 'PUBLISHED', site.url('/ok'));
    await database.client.game.update({
      where: { id: binned.id },
      data: { deletedAt: new Date() },
    });

    const jobsBefore = testApp.jobs.length;
    const response = await internal('/internal/external-url-checks');
    expect(response.statusCode, response.body).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    const { queued } = QueuedBody.parse(response.json()).data;
    const added = testApp.jobs.slice(jobsBefore);
    expect(added).toHaveLength(queued);
    const today = clock.now().toISOString().slice(0, 10);
    expect(added).toContainEqual({
      name: 'check-external-url',
      payload: { gameId: published.id, date: today },
    });
    const queuedIds = added.map((job): unknown =>
      typeof job.payload === 'object' && job.payload !== null
        ? Reflect.get(job.payload, 'gameId')
        : undefined,
    );
    for (const skipped of [withoutAddress, draft, uploaded, binned]) {
      expect(queuedIds).not.toContain(skipped.id);
    }
  });

  it('saves a changed result without moving updatedAt, and audits only a change of status', async () => {
    answers.set('/recheck', html());
    const game = await createReadyExternalGame();
    await savedSource(game.id, site.url('/recheck'));
    await database.client.game.update({
      where: { id: game.id },
      data: { status: 'PUBLISHED', publishedAt: new Date() },
    });
    const updatedAt = (await gameRow(game.id)).updatedAt;
    clock.advance(60_000);

    answers.set('/recheck', html({ 'x-frame-options': 'DENY' }));
    const first = await internal(`/internal/external-url-checks/${game.id}`);
    expect(first.statusCode, first.body).toBe(200);
    expect(RecheckBody.parse(first.json()).data).toEqual({ externalCheckStatus: 'INVALID' });
    const row = await gameRow(game.id);
    expect(row.externalCheckStatus).toBe('INVALID');
    expect(row.externalCheckReason).toContain('does not allow its games to be embedded');
    expect(row.externalCheckedAt?.getTime()).toBe(clock.now().getTime());
    expect(row.updatedAt).toEqual(updatedAt);
    // Not unpublished automatically.
    expect(row.status).toBe('PUBLISHED');

    const second = await internal(`/internal/external-url-checks/${game.id}`);
    expect(RecheckBody.parse(second.json()).data).toEqual({ externalCheckStatus: 'INVALID' });
    const changes = await auditsOf(game.id, 'games.external_check_changed');
    expect(changes).toHaveLength(1);
    expect(changes[0]?.adminUserId).toBeNull();
    expect(changes[0]?.details).toMatchObject({ before: 'VALID', after: 'INVALID' });

    answers.set('/recheck', html());
    await internal(`/internal/external-url-checks/${game.id}`);
    expect(await auditsOf(game.id, 'games.external_check_changed')).toHaveLength(2);
    expect((await gameRow(game.id)).externalCheckStatus).toBe('VALID');
  });

  it('does not save a result for an address that changed during the check', async () => {
    const game = await createGame('EXTERNAL_URL', 'PUBLISHED', site.url('/changing'));
    await database.client.game.update({
      where: { id: game.id },
      data: { externalCheckStatus: 'VALID' },
    });
    answers.set('/changing', (response) => {
      void database.client.game
        .update({ where: { id: game.id }, data: { externalUrl: site.url('/ok-2') } })
        .then(() => {
          html({ 'x-frame-options': 'DENY' })(response);
        });
    });
    const response = await internal(`/internal/external-url-checks/${game.id}`);
    expect(RecheckBody.parse(response.json()).data).toEqual({ externalCheckStatus: null });
    const row = await gameRow(game.id);
    expect(row.externalUrl).toBe('https://games.test/ok-2');
    expect(row.externalCheckStatus).toBe('VALID');
  });

  it('skips a game that is not external, has no address, is in the bin or does not exist', async () => {
    const uploaded = await createGame('ZIP_UPLOAD', 'PUBLISHED', site.url('/ok'));
    const withoutAddress = await createGame('EXTERNAL_URL', 'DRAFT');
    const binned = await createGame('EXTERNAL_URL', 'PUBLISHED', site.url('/ok'));
    await database.client.game.update({
      where: { id: binned.id },
      data: { deletedAt: new Date() },
    });
    for (const gameId of [uploaded.id, withoutAddress.id, binned.id, UNKNOWN_ID]) {
      const response = await internal(`/internal/external-url-checks/${gameId}`);
      expect(response.statusCode, response.body).toBe(200);
      expect(RecheckBody.parse(response.json()).data).toEqual({ externalCheckStatus: null });
    }
    expect((await gameRow(binned.id)).externalCheckStatus).toBeNull();
  });
});

describe('external URL checks failed in a row (P6-BE-15)', () => {
  const STAFF = 'staff.alerts@example.test';

  beforeAll(async () => {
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

  async function publishedFailingGame(path: string) {
    answers.set(path, html());
    const game = await createReadyExternalGame();
    await savedSource(game.id, site.url(path));
    await database.client.game.update({
      where: { id: game.id },
      data: { status: 'PUBLISHED', publishedAt: new Date() },
    });
    answers.set(path, html({ 'x-frame-options': 'DENY' }));
    return game;
  }

  async function recheck(gameId: string): Promise<number> {
    const response = await internal(`/internal/external-url-checks/${gameId}`);
    expect(response.statusCode, response.body).toBe(200);
    return (await gameRow(gameId)).externalCheckFailures;
  }

  function alertsFor(gameId: string) {
    return testApp.emails.filter(
      (email) =>
        email.template === 'staff-external-game-failing' && email.dedupeKey.includes(gameId),
    );
  }

  async function failingIds(): Promise<string[]> {
    const response = await testApp.app.inject({
      url: '/v1/admin/games?externalCheckFailing=true&pageSize=100',
      cookies: admin.cookies,
    });
    expect(response.statusCode, response.body).toBe(200);
    return listOf(AdminGameListItemSchema)
      .parse(response.json())
      .data.map((item) => item.id);
  }

  it('counts failures in a row, emails staff once on the third, and a VALID result resets the count', async () => {
    const game = await publishedFailingGame('/failing-three');

    expect(await recheck(game.id)).toBe(1);
    expect(await recheck(game.id)).toBe(2);
    expect(alertsFor(game.id)).toHaveLength(0);
    expect(await failingIds()).not.toContain(game.id);

    expect(await recheck(game.id)).toBe(3);
    const day = clock.now().toISOString().slice(0, 10);
    const [alert] = alertsFor(game.id);
    expect(alertsFor(game.id)).toHaveLength(1);
    expect(alert).toMatchObject({
      to: STAFF,
      dedupeKey: `external-game-failing:${game.id}:${day}:${recipientHash(STAFF)}`,
      fromName: 'Zappyo',
    });
    if (alert?.template === 'staff-external-game-failing') {
      const { variables } = alert;
      expect(variables.gameTitle).toBe('Sudoku Classic');
      expect(variables.externalUrl).toBe('https://games.test/failing-three');
      expect(variables.failureCount).toBe(3);
      expect(variables.lastFailure).toContain('does not allow its games to be embedded');
      expect(variables.gameUrl).toMatch(new RegExp(`/games/${game.id}$`));
    }
    // The admin table flags the game, and its detail shows the count.
    expect(await failingIds()).toContain(game.id);
    const detail = await testApp.app.inject({
      url: `/v1/admin/games/${game.id}`,
      cookies: admin.cookies,
    });
    expect(dataOf(AdminGameSchema).parse(detail.json()).data.externalCheckFailures).toBe(3);

    // A fourth failure the same day has the same dedupe key, so the queue keeps one email.
    expect(await recheck(game.id)).toBe(4);
    expect(new Set(alertsFor(game.id).map((email) => email.dedupeKey)).size).toBe(1);

    answers.set('/failing-three', html());
    expect(await recheck(game.id)).toBe(0);
    expect(await failingIds()).not.toContain(game.id);
  });

  it('starts a new count for a new address', async () => {
    const game = await publishedFailingGame('/failing-new-address');
    await recheck(game.id);
    expect(await recheck(game.id)).toBe(2);

    // Same address, still failing: the admin's check keeps counting from where it was.
    await database.client.game.update({ where: { id: game.id }, data: { status: 'DRAFT' } });
    await savedSource(game.id, site.url('/failing-new-address'));
    expect((await gameRow(game.id)).externalCheckFailures).toBe(2);

    answers.set('/failing-other', html({ 'x-frame-options': 'DENY' }));
    await savedSource(game.id, site.url('/failing-other'));
    expect((await gameRow(game.id)).externalCheckFailures).toBe(0);
  });

  it('emails no one about a game that is not published', async () => {
    const game = await publishedFailingGame('/failing-draft');
    await database.client.game.update({ where: { id: game.id }, data: { status: 'DRAFT' } });
    for (let check = 0; check < 3; check += 1) {
      await recheck(game.id);
    }
    expect((await gameRow(game.id)).externalCheckFailures).toBe(3);
    expect(alertsFor(game.id)).toHaveLength(0);
  });
});
