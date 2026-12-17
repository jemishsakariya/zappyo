/**
 * P2-BE-05: upload sessions against a real database and the local Garage. Parts go to storage with the
 * signed URLs, as a browser sends them. Every test makes its own game, so the tests do not depend on each
 * other.
 */
import { randomBytes } from 'node:crypto';

import { createStorage, parseStorageConfig, type Storage } from '@zappyo/storage';
import {
  CompletedUploadSchema,
  dataOf,
  ErrorBodySchema,
  SETTINGS_DEFAULTS,
  SignedUploadUrlsSchema,
  SUPER_ADMIN_ROLE_KEY,
  UploadLimitsSchema,
  UploadSessionDetailSchema,
  UploadSessionSchema,
  type UploadSession,
} from '@zappyo/validation';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { DEFAULT_RATE_LIMITS } from '#src/common/rate-limit/buckets.js';
import { buildTestApp, type TestApp } from '#test/helpers/build-test-app.js';
import { loginAsAdmin, type SignedInAdmin } from '#test/helpers/login-as-admin.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';

const database = useTestDatabase();
const redis = useTestRedis();
const STORAGE_ENV = inject('storageEnv');

const MIB = 1024 * 1024;
const SessionBody = dataOf(UploadSessionSchema);
const DetailBody = dataOf(UploadSessionDetailSchema);
const CompletedBody = dataOf(CompletedUploadSchema);

let storage: Storage;

beforeAll(() => {
  storage = createStorage(parseStorageConfig(STORAGE_ENV));
});

afterAll(() => {
  storage.close();
});

function unique(): string {
  return randomBytes(6).toString('hex');
}

function send(
  testApp: TestApp,
  actor: SignedInAdmin,
  method: 'GET' | 'POST' | 'DELETE',
  url: string,
  payload?: object,
) {
  return testApp.app.inject({
    method,
    url,
    cookies: actor.cookies,
    ...(method === 'GET' ? {} : { headers: actor.writeHeaders }),
    ...(payload === undefined ? {} : { payload }),
  });
}

function errorCode(response: { json: () => unknown }): string {
  return ErrorBodySchema.parse(response.json()).error.code;
}

async function setUp(): Promise<{ testApp: TestApp; actor: SignedInAdmin }> {
  const testApp = await buildTestApp({
    database: database.client,
    redis,
    environment: STORAGE_ENV,
  });
  const actor = await loginAsAdmin(database.client, { roleKeys: [SUPER_ADMIN_ROLE_KEY] });
  return { testApp, actor };
}

async function createGame() {
  return database.client.game.create({
    data: {
      gameKey: `g${unique()}`,
      slug: `game-${unique()}`,
      title: 'Upload test',
      integrationMethod: 'ZIP_UPLOAD',
    },
  });
}

async function openSession(
  testApp: TestApp,
  actor: SignedInAdmin,
  gameId: string,
  sizeBytes: number,
): Promise<UploadSession> {
  const response = await send(testApp, actor, 'POST', '/v1/admin/upload-sessions', {
    purpose: 'GAME_BUILD',
    kind: 'ZIP',
    gameId,
    fileName: 'game.zip',
    sizeBytes,
  });
  expect(response.statusCode, response.body).toBe(201);
  return SessionBody.parse(response.json()).data;
}

/** Signs the part and sends it straight to storage, as the browser does. Returns its ETag. */
async function uploadPart(
  testApp: TestApp,
  actor: SignedInAdmin,
  sessionId: string,
  partNumber: number,
  body: Buffer,
): Promise<string> {
  const signed = await send(
    testApp,
    actor,
    'POST',
    `/v1/admin/upload-sessions/${sessionId}/parts`,
    {
      partNumbers: [partNumber],
    },
  );
  expect(signed.statusCode, signed.body).toBe(200);
  const [url] = SignedUploadUrlsSchema.parse(signed.json()).data;
  if (url === undefined) {
    throw new Error('No URL was signed.');
  }
  const response = await fetch(url.url, { method: 'PUT', body });
  expect(response.status).toBe(200);
  return response.headers.get('etag') ?? '';
}

describe('a full upload', () => {
  it('uploads in parts, resumes, completes, and queues a build with the next version', async () => {
    const { testApp, actor } = await setUp();
    const game = await createGame();
    const size = 16 * MIB + 1_000;
    const session = await openSession(testApp, actor, game.id, size);
    expect(session).toMatchObject({
      status: 'OPEN',
      partSizeBytes: 16 * MIB,
      partCount: 2,
      declaredSizeBytes: size,
    });

    const first = await uploadPart(testApp, actor, session.id, 1, Buffer.alloc(16 * MIB, 1));

    // The browser stops; on resume it asks what already arrived and sends only the rest.
    const status = DetailBody.parse(
      (await send(testApp, actor, 'GET', `/v1/admin/upload-sessions/${session.id}`)).json(),
    ).data;
    expect(status.uploadedParts).toEqual([{ partNumber: 1, sizeBytes: 16 * MIB, etag: first }]);
    const second = await uploadPart(testApp, actor, session.id, 2, Buffer.alloc(1_000, 2));

    const completed = await send(
      testApp,
      actor,
      'POST',
      `/v1/admin/upload-sessions/${session.id}/complete`,
      {
        parts: [
          { partNumber: 1, etag: first },
          { partNumber: 2, etag: second },
        ],
      },
    );
    expect(completed.statusCode, completed.body).toBe(202);
    const { buildId } = CompletedBody.parse(completed.json()).data;
    if (buildId === null) {
      throw new Error('No build was created.');
    }

    const build = await database.client.gameBuild.findUniqueOrThrow({ where: { id: buildId } });
    expect(build).toMatchObject({
      status: 'QUEUED',
      versionNumber: 1,
      uploadSessionId: session.id,
      storagePrefix: `games/${game.gameKey}/builds/${buildId}/`,
    });
    const stored = await storage.headObject('quarantine', `uploads/${session.id}/archive.zip`);
    expect(stored?.size).toBe(size);
    expect(testApp.jobs).toEqual([{ name: 'process-build', payload: { buildId } }]);
    expect(
      await database.client.auditLog.count({
        where: { action: 'game_builds.uploaded', entityId: buildId },
      }),
    ).toBe(1);

    const after = DetailBody.parse(
      (await send(testApp, actor, 'GET', `/v1/admin/upload-sessions/${session.id}`)).json(),
    ).data;
    expect(after.status).toBe('COMPLETED');
    await testApp.close();
  });

  it('gives two uploads finished at the same time different version numbers', async () => {
    const { testApp, actor } = await setUp();
    const game = await createGame();
    const sessions = await Promise.all([
      openSession(testApp, actor, game.id, 10),
      openSession(testApp, actor, game.id, 10),
    ]);
    const etags = await Promise.all(
      sessions.map(async (session) =>
        uploadPart(testApp, actor, session.id, 1, Buffer.alloc(10, 7)),
      ),
    );
    const responses = await Promise.all(
      sessions.map(async (session, index) =>
        send(testApp, actor, 'POST', `/v1/admin/upload-sessions/${session.id}/complete`, {
          parts: [{ partNumber: 1, etag: etags[index] }],
        }),
      ),
    );
    expect(responses.map((response) => response.statusCode)).toEqual([202, 202]);
    const builds = await database.client.gameBuild.findMany({ where: { gameId: game.id } });
    expect(builds.map((build) => build.versionNumber).sort()).toEqual([1, 2]);
    await testApp.close();
  });
});

describe('limits and checks', () => {
  it('refuses a declared size above the limit before anything is signed', async () => {
    const { testApp, actor } = await setUp();
    const game = await createGame();
    const response = await send(testApp, actor, 'POST', '/v1/admin/upload-sessions', {
      purpose: 'GAME_BUILD',
      kind: 'ZIP',
      gameId: game.id,
      fileName: 'huge.zip',
      sizeBytes: 2 * 1024 * MIB,
    });
    expect(response.statusCode).toBe(413);
    expect(errorCode(response)).toBe('UPLOAD_TOO_LARGE');
    expect(await database.client.uploadSession.count({ where: { gameId: game.id } })).toBe(0);
    await testApp.close();
  });

  it('refuses a stored size that differs from the declared one, and deletes the file', async () => {
    const { testApp, actor } = await setUp();
    const game = await createGame();
    const session = await openSession(testApp, actor, game.id, 2_000);
    const etag = await uploadPart(testApp, actor, session.id, 1, Buffer.alloc(1_000, 3));
    const response = await send(
      testApp,
      actor,
      'POST',
      `/v1/admin/upload-sessions/${session.id}/complete`,
      { parts: [{ partNumber: 1, etag }] },
    );
    expect(response.statusCode).toBe(422);
    expect(errorCode(response)).toBe('UPLOAD_SIZE_MISMATCH');
    expect(await storage.headObject('quarantine', `uploads/${session.id}/archive.zip`)).toBeNull();
    expect(await database.client.gameBuild.count({ where: { gameId: game.id } })).toBe(0);
    const row = await database.client.uploadSession.findUniqueOrThrow({
      where: { id: session.id },
    });
    expect(row.status).toBe('ABORTED');
    await testApp.close();
  });

  it('refuses to complete while a part is missing or has another ETag', async () => {
    const { testApp, actor } = await setUp();
    const game = await createGame();
    const session = await openSession(testApp, actor, game.id, 16 * MIB + 10);
    const first = await uploadPart(testApp, actor, session.id, 1, Buffer.alloc(16 * MIB, 1));
    const missing = await send(
      testApp,
      actor,
      'POST',
      `/v1/admin/upload-sessions/${session.id}/complete`,
      {
        parts: [
          { partNumber: 1, etag: first },
          { partNumber: 2, etag: '"nope"' },
        ],
      },
    );
    expect(missing.statusCode).toBe(400);
    expect(ErrorBodySchema.parse(missing.json()).error.details).toEqual({ partNumbers: [2] });

    const incomplete = await send(
      testApp,
      actor,
      'POST',
      `/v1/admin/upload-sessions/${session.id}/complete`,
      { parts: [{ partNumber: 1, etag: first }] },
    );
    expect(incomplete.statusCode).toBe(400);
    await send(testApp, actor, 'DELETE', `/v1/admin/upload-sessions/${session.id}`);
    await testApp.close();
  });

  it('refuses a part number beyond the plan and video uploads for now', async () => {
    const { testApp, actor } = await setUp();
    const game = await createGame();
    const session = await openSession(testApp, actor, game.id, 10);
    const beyond = await send(
      testApp,
      actor,
      'POST',
      `/v1/admin/upload-sessions/${session.id}/parts`,
      { partNumbers: [2] },
    );
    expect(beyond.statusCode).toBe(400);

    const video = await send(testApp, actor, 'POST', '/v1/admin/upload-sessions', {
      purpose: 'MEDIA',
      kind: 'SINGLE_FILE',
      fileName: 'trailer.mp4',
      mimeType: 'video/mp4',
      sizeBytes: 100,
    });
    expect(video.statusCode).toBe(422);
    await testApp.close();
  });

  it('limits part signing with the upload-sign bucket', async () => {
    const testApp = await buildTestApp({
      database: database.client,
      redis,
      environment: STORAGE_ENV,
      rateLimits: {
        ...DEFAULT_RATE_LIMITS,
        'upload-sign': { limit: 2, windowSeconds: 60, failClosed: false },
      },
    });
    const actor = await loginAsAdmin(database.client, { roleKeys: [SUPER_ADMIN_ROLE_KEY] });
    const game = await createGame();
    const session = await openSession(testApp, actor, game.id, 10);
    const url = `/v1/admin/upload-sessions/${session.id}/parts`;
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 3; attempt += 1) {
      // An address of its own: the file's other tests count against 127.0.0.1.
      const response = await testApp.app.inject({
        method: 'POST',
        url,
        cookies: actor.cookies,
        headers: actor.writeHeaders,
        payload: { partNumbers: [1] },
        remoteAddress: '203.0.113.77',
      });
      statuses.push(response.statusCode);
    }
    expect(statuses).toEqual([200, 200, 429]);
    await testApp.close();
  });

  it('accepts a folder manifest larger than the other admin routes allow (P8-BE-07)', async () => {
    const { testApp, actor } = await setUp();
    const game = await createGame();
    // 12,000 entries with 400-byte paths: about 5 MB, over the 4 MiB of the other admin routes.
    const manifest = Array.from({ length: 12_000 }, (_, index) => ({
      relativePath: `assets/${'a'.repeat(190)}/${'b'.repeat(190)}/${String(index).padStart(5, '0')}.png`,
      sizeBytes: 1,
    }));
    const body = {
      purpose: 'GAME_BUILD',
      kind: 'FOLDER',
      gameId: game.id,
      fileName: 'big',
      manifest,
    };
    expect(JSON.stringify(body).length).toBeGreaterThan(4 * MIB);

    const response = await send(testApp, actor, 'POST', '/v1/admin/upload-sessions', body);

    expect(response.statusCode, response.body).toBe(201);
    await testApp.close();
  });

  it('refuses an admin body over 4 MiB with PAYLOAD_TOO_LARGE and reads one under it (P8-BE-07)', async () => {
    const { testApp, actor } = await setUp();
    const game = await createGame();
    const session = await openSession(testApp, actor, game.id, 10);
    const url = `/v1/admin/upload-sessions/${session.id}/parts`;

    const tooLarge = await send(testApp, actor, 'POST', url, { filler: 'x'.repeat(4.1 * MIB) });
    // Over the 1 MiB of public routes, so it is read and then refused by the schema.
    const readable = await send(testApp, actor, 'POST', url, { filler: 'x'.repeat(2 * MIB) });

    expect(tooLarge.statusCode).toBe(413);
    expect(errorCode(tooLarge)).toBe('PAYLOAD_TOO_LARGE');
    expect(readable.statusCode).toBe(400);
    expect(errorCode(readable)).toBe('VALIDATION_ERROR');
    await testApp.close();
  });
});

const FOLDER_FILES: Record<string, Buffer> = {
  'index.html': Buffer.from('<canvas></canvas><script src="js/game.js"></script>'),
  'js/game.js': Buffer.from('requestAnimationFrame(() => {});'),
  'img/sprites/hero.png': Buffer.alloc(300, 9),
  'Build/empty.data': Buffer.alloc(0),
};

function manifestOf(files: Record<string, Buffer>) {
  return Object.entries(files).map(([relativePath, data]) => ({
    relativePath,
    sizeBytes: data.length,
  }));
}

async function openFolder(
  testApp: TestApp,
  actor: SignedInAdmin,
  gameId: string,
  manifest: { relativePath: string; sizeBytes: number }[],
) {
  return send(testApp, actor, 'POST', '/v1/admin/upload-sessions', {
    purpose: 'GAME_BUILD',
    kind: 'FOLDER',
    gameId,
    fileName: 'my-game',
    manifest,
  });
}

/** Signs folder files and sends each straight to storage, as the browser does. */
async function uploadFiles(
  testApp: TestApp,
  actor: SignedInAdmin,
  sessionId: string,
  files: Record<string, Buffer>,
): Promise<void> {
  const signed = await send(
    testApp,
    actor,
    'POST',
    `/v1/admin/upload-sessions/${sessionId}/parts`,
    {
      relativePaths: Object.keys(files),
    },
  );
  expect(signed.statusCode, signed.body).toBe(200);
  for (const url of SignedUploadUrlsSchema.parse(signed.json()).data) {
    expect(url.partNumber).toBeNull();
    const body = files[url.relativePath ?? ''] ?? Buffer.alloc(0);
    const response = await fetch(url.url, {
      method: 'PUT',
      body,
      headers: { 'content-type': 'application/octet-stream' },
    });
    expect(response.status, await response.text()).toBe(200);
  }
}

async function detailOf(testApp: TestApp, actor: SignedInAdmin, sessionId: string) {
  return DetailBody.parse(
    (await send(testApp, actor, 'GET', `/v1/admin/upload-sessions/${sessionId}`)).json(),
  ).data;
}

describe('folder uploads', () => {
  it('keeps the folder structure in quarantine, resumes, and queues a build', async () => {
    const { testApp, actor } = await setUp();
    const game = await createGame();
    const opened = await openFolder(testApp, actor, game.id, manifestOf(FOLDER_FILES));
    expect(opened.statusCode, opened.body).toBe(201);
    const session = SessionBody.parse(opened.json()).data;
    expect(session).toMatchObject({
      kind: 'FOLDER',
      status: 'OPEN',
      declaredSizeBytes: 51 + 32 + 300,
      partSizeBytes: null,
      partCount: null,
    });
    expect(await detailOf(testApp, actor, session.id)).toMatchObject({
      uploadedParts: [],
      uploadedFiles: [],
    });

    const { 'index.html': index, 'js/game.js': script, ...rest } = FOLDER_FILES;
    await uploadFiles(testApp, actor, session.id, {
      'index.html': index ?? Buffer.alloc(0),
      'js/game.js': script ?? Buffer.alloc(0),
    });
    // The browser stops; on resume it asks which files already arrived and sends only the rest.
    expect((await detailOf(testApp, actor, session.id)).uploadedFiles).toEqual([
      'index.html',
      'js/game.js',
    ]);
    await uploadFiles(testApp, actor, session.id, rest);

    const withParts = await send(
      testApp,
      actor,
      'POST',
      `/v1/admin/upload-sessions/${session.id}/complete`,
      { parts: [{ partNumber: 1, etag: '"x"' }] },
    );
    expect(withParts.statusCode).toBe(400);
    const completed = await send(
      testApp,
      actor,
      'POST',
      `/v1/admin/upload-sessions/${session.id}/complete`,
      {},
    );
    expect(completed.statusCode, completed.body).toBe(202);
    const { buildId } = CompletedBody.parse(completed.json()).data;
    const build = await database.client.gameBuild.findUniqueOrThrow({
      where: { id: buildId ?? '' },
    });
    expect(build).toMatchObject({
      status: 'QUEUED',
      versionNumber: 1,
      uploadSessionId: session.id,
    });
    expect(testApp.jobs).toEqual([{ name: 'process-build', payload: { buildId } }]);

    const keys: Record<string, number> = {};
    for await (const object of storage.listObjects('quarantine', `uploads/${session.id}/`)) {
      keys[object.key] = object.size;
    }
    expect(keys).toEqual(
      Object.fromEntries(
        Object.entries(FOLDER_FILES).map(([path, data]) => [
          `uploads/${session.id}/files/${path}`,
          data.length,
        ]),
      ),
    );
    expect(await detailOf(testApp, actor, session.id)).toMatchObject({
      status: 'COMPLETED',
      uploadedFiles: [],
    });
    await testApp.close();
  });

  it('refuses a manifest with an unsafe path before anything is signed', async () => {
    const { testApp, actor } = await setUp();
    const game = await createGame();
    for (const relativePath of ['../outside.js', 'a/../../b.js', 'C:/x.js']) {
      const response = await openFolder(testApp, actor, game.id, [
        { relativePath: 'index.html', sizeBytes: 1 },
        { relativePath, sizeBytes: 1 },
      ]);
      expect(response.statusCode, relativePath).toBe(400);
    }
    const twice = await openFolder(testApp, actor, game.id, [
      { relativePath: 'js/Game.js', sizeBytes: 1 },
      { relativePath: 'JS/game.js', sizeBytes: 1 },
    ]);
    expect(twice.statusCode).toBe(400);
    expect(ErrorBodySchema.parse(twice.json()).error.details).toEqual({
      relativePath: 'JS/game.js',
    });
    expect(await database.client.uploadSession.count({ where: { gameId: game.id } })).toBe(0);
    await testApp.close();
  });

  it('refuses too many files, and a file too big for a folder upload', async () => {
    const { testApp, actor } = await setUp();
    const game = await createGame();
    await database.client.siteSetting.upsert({
      where: { groupKey: 'uploads' },
      create: { groupKey: 'uploads', value: { maxFileCount: 3 } },
      update: { value: { maxFileCount: 3 } },
    });
    try {
      const tooMany = await openFolder(testApp, actor, game.id, manifestOf(FOLDER_FILES));
      expect(tooMany.statusCode).toBe(413);
      expect(errorCode(tooMany)).toBe('UPLOAD_TOO_LARGE');
      expect(ErrorBodySchema.parse(tooMany.json()).error.details).toEqual({ maxFileCount: 3 });
    } finally {
      await database.client.siteSetting.delete({ where: { groupKey: 'uploads' } });
    }
    const big = await openFolder(testApp, actor, game.id, [
      { relativePath: 'Build/game.data', sizeBytes: 64 * MIB + 1 },
    ]);
    expect(big.statusCode).toBe(413);
    expect(await database.client.uploadSession.count({ where: { gameId: game.id } })).toBe(0);
    await testApp.close();
  });

  it('signs only manifest paths, for exactly their declared size', async () => {
    const { testApp, actor } = await setUp();
    const game = await createGame();
    const session = SessionBody.parse(
      (await openFolder(testApp, actor, game.id, manifestOf(FOLDER_FILES))).json(),
    ).data;
    const parts = `/v1/admin/upload-sessions/${session.id}/parts`;
    const unknown = await send(testApp, actor, 'POST', parts, {
      relativePaths: ['index.html', 'extra.js'],
    });
    expect(unknown.statusCode).toBe(400);
    expect(ErrorBodySchema.parse(unknown.json()).error.details).toEqual({
      relativePaths: ['extra.js'],
    });
    expect((await send(testApp, actor, 'POST', parts, { partNumbers: [1] })).statusCode).toBe(400);

    const signed = await send(testApp, actor, 'POST', parts, { relativePaths: ['js/game.js'] });
    const [url] = SignedUploadUrlsSchema.parse(signed.json()).data;
    const longer = await fetch(url?.url ?? '', {
      method: 'PUT',
      body: Buffer.alloc(100, 1),
      headers: { 'content-type': 'application/octet-stream' },
    });
    expect(longer.ok).toBe(false);
    expect((await detailOf(testApp, actor, session.id)).uploadedFiles).toEqual([]);
    const withParts = await send(
      testApp,
      actor,
      'POST',
      `/v1/admin/upload-sessions/${session.id}/complete`,
      { parts: [{ partNumber: 1, etag: '"x"' }] },
    );
    expect(withParts.statusCode).toBe(400);
    await send(testApp, actor, 'DELETE', `/v1/admin/upload-sessions/${session.id}`);
    await testApp.close();
  });

  it('refuses to complete while a file is missing or has the wrong size', async () => {
    const { testApp, actor } = await setUp();
    const game = await createGame();
    const session = SessionBody.parse(
      (await openFolder(testApp, actor, game.id, manifestOf(FOLDER_FILES))).json(),
    ).data;
    const complete = async () =>
      send(testApp, actor, 'POST', `/v1/admin/upload-sessions/${session.id}/complete`, {});
    const { 'img/sprites/hero.png': hero, ...others } = FOLDER_FILES;
    await uploadFiles(testApp, actor, session.id, others);

    const missing = await complete();
    expect(missing.statusCode).toBe(400);
    expect(ErrorBodySchema.parse(missing.json()).error.details).toEqual({
      relativePaths: ['img/sprites/hero.png'],
    });

    // A file of the wrong size (written past the signed URL) is deleted, and the session stays open.
    const heroKey = `uploads/${session.id}/files/img/sprites/hero.png`;
    await storage.putObject('quarantine', heroKey, Buffer.alloc(10), {
      contentType: 'application/octet-stream',
    });
    expect((await detailOf(testApp, actor, session.id)).uploadedFiles).not.toContain(
      'img/sprites/hero.png',
    );
    const wrong = await complete();
    expect(wrong.statusCode).toBe(422);
    expect(errorCode(wrong)).toBe('UPLOAD_SIZE_MISMATCH');
    expect(ErrorBodySchema.parse(wrong.json()).error.details).toEqual({
      relativePaths: ['img/sprites/hero.png'],
    });
    expect(await storage.headObject('quarantine', heroKey)).toBeNull();
    expect(await database.client.gameBuild.count({ where: { gameId: game.id } })).toBe(0);

    await uploadFiles(testApp, actor, session.id, {
      'img/sprites/hero.png': hero ?? Buffer.alloc(0),
    });
    expect((await complete()).statusCode).toBe(202);
    await testApp.close();
  });

  it('abort deletes the files that arrived', async () => {
    const { testApp, actor } = await setUp();
    const game = await createGame();
    const session = SessionBody.parse(
      (await openFolder(testApp, actor, game.id, manifestOf(FOLDER_FILES))).json(),
    ).data;
    await uploadFiles(testApp, actor, session.id, {
      'index.html': FOLDER_FILES['index.html'] ?? Buffer.alloc(0),
    });
    const aborted = await send(testApp, actor, 'DELETE', `/v1/admin/upload-sessions/${session.id}`);
    expect(aborted.statusCode).toBe(204);
    expect(
      await storage.headObject('quarantine', `uploads/${session.id}/files/index.html`),
    ).toBeNull();
    expect((await detailOf(testApp, actor, session.id)).status).toBe('ABORTED');
    await testApp.close();
  });
});

describe('cancel and expiry', () => {
  it('abort deletes the parts and ends the session', async () => {
    const { testApp, actor } = await setUp();
    const game = await createGame();
    const session = await openSession(testApp, actor, game.id, 10);
    await uploadPart(testApp, actor, session.id, 1, Buffer.alloc(10, 1));
    const row = await database.client.uploadSession.findUniqueOrThrow({
      where: { id: session.id },
    });

    const response = await send(
      testApp,
      actor,
      'DELETE',
      `/v1/admin/upload-sessions/${session.id}`,
    );
    expect(response.statusCode).toBe(204);
    await expect(
      storage.listUploadedParts('quarantine', row.storageKey, row.multipartUploadId ?? ''),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    const sign = await send(
      testApp,
      actor,
      'POST',
      `/v1/admin/upload-sessions/${session.id}/parts`,
      {
        partNumbers: [1],
      },
    );
    expect(sign.statusCode).toBe(409);
    expect(errorCode(sign)).toBe('INVALID_STATE_TRANSITION');
    await testApp.close();
  });

  it('refuses parts and completion once the session has expired', async () => {
    const { testApp, actor } = await setUp();
    const game = await createGame();
    const session = await openSession(testApp, actor, game.id, 10);
    const etag = await uploadPart(testApp, actor, session.id, 1, Buffer.alloc(10, 1));
    await database.client.uploadSession.update({
      where: { id: session.id },
      data: { expiresAt: new Date(Date.now() - 1_000) },
    });

    const status = DetailBody.parse(
      (await send(testApp, actor, 'GET', `/v1/admin/upload-sessions/${session.id}`)).json(),
    ).data;
    expect(status.status).toBe('EXPIRED');
    const sign = await send(
      testApp,
      actor,
      'POST',
      `/v1/admin/upload-sessions/${session.id}/parts`,
      {
        partNumbers: [1],
      },
    );
    expect(sign.statusCode).toBe(409);
    const complete = await send(
      testApp,
      actor,
      'POST',
      `/v1/admin/upload-sessions/${session.id}/complete`,
      { parts: [{ partNumber: 1, etag }] },
    );
    expect(complete.statusCode).toBe(409);
    expect(await database.client.gameBuild.count({ where: { gameId: game.id } })).toBe(0);
    await testApp.close();
  });
});

describe('who may upload', () => {
  it('lets nobody but the owner see, sign, complete or cancel a session', async () => {
    const { testApp, actor } = await setUp();
    const game = await createGame();
    const session = await openSession(testApp, actor, game.id, 10);
    const other = await loginAsAdmin(database.client, { permissions: ['builds.upload'] });
    const base = `/v1/admin/upload-sessions/${session.id}`;
    const attempts = await Promise.all([
      send(testApp, other, 'GET', base),
      send(testApp, other, 'POST', `${base}/parts`, { partNumbers: [1] }),
      send(testApp, other, 'POST', `${base}/complete`, { parts: [{ partNumber: 1, etag: '"x"' }] }),
      send(testApp, other, 'DELETE', base),
    ]);
    expect(attempts.map((response) => response.statusCode)).toEqual([403, 403, 403, 403]);
    await send(testApp, actor, 'DELETE', base);
    await testApp.close();
  });

  it('needs builds.upload to upload a game build', async () => {
    const { testApp } = await setUp();
    const game = await createGame();
    const editor = await loginAsAdmin(database.client, { permissions: ['games.edit'] });
    const response = await send(testApp, editor, 'POST', '/v1/admin/upload-sessions', {
      purpose: 'GAME_BUILD',
      kind: 'ZIP',
      gameId: game.id,
      fileName: 'game.zip',
      sizeBytes: 10,
    });
    expect(response.statusCode).toBe(403);
    await testApp.close();
  });
});

describe('upload limits', () => {
  const DEFAULTS = SETTINGS_DEFAULTS.uploads;
  const LimitsBody = dataOf(UploadLimitsSchema);

  it('shows the limits to an admin who may upload media or builds, without settings.manage', async () => {
    const { testApp } = await setUp();
    for (const permission of ['media.manage', 'builds.upload'] as const) {
      const uploader = await loginAsAdmin(database.client, { permissions: [permission] });
      const response = await send(testApp, uploader, 'GET', '/v1/admin/upload-limits');
      expect(response.statusCode).toBe(200);
      // Only the five limits: not the forbidden file types or the compression ratio.
      expect(response.json()).toEqual({
        data: {
          maxArchiveBytes: DEFAULTS.maxArchiveBytes,
          maxExtractedBytes: DEFAULTS.maxExtractedBytes,
          maxFileCount: DEFAULTS.maxFileCount,
          maxSingleFileBytes: DEFAULTS.maxSingleFileBytes,
          maxMediaBytes: DEFAULTS.maxMediaBytes,
        },
      });
    }
    await testApp.close();
  });

  it('follows a changed setting at once', async () => {
    const { testApp } = await setUp();
    const uploader = await loginAsAdmin(database.client, { permissions: ['media.manage'] });
    await database.client.siteSetting.upsert({
      where: { groupKey: 'uploads' },
      create: { groupKey: 'uploads', value: { maxMediaBytes: 2 * MIB } },
      update: { value: { maxMediaBytes: 2 * MIB } },
    });
    try {
      const response = await send(testApp, uploader, 'GET', '/v1/admin/upload-limits');
      expect(LimitsBody.parse(response.json()).data.maxMediaBytes).toBe(2 * MIB);
    } finally {
      await database.client.siteSetting.delete({ where: { groupKey: 'uploads' } });
    }
    await testApp.close();
  });

  it('is refused without an upload permission, and without a session', async () => {
    const { testApp } = await setUp();
    const editor = await loginAsAdmin(database.client, { permissions: ['games.edit'] });
    const refused = await send(testApp, editor, 'GET', '/v1/admin/upload-limits');
    expect(refused.statusCode).toBe(403);
    expect(errorCode(refused)).toBe('FORBIDDEN');
    const anonymous = await testApp.app.inject({ method: 'GET', url: '/v1/admin/upload-limits' });
    expect(anonymous.statusCode).toBe(401);
    await testApp.close();
  });
});
