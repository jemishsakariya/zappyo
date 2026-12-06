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
  SignedUploadUrlsSchema,
  SUPER_ADMIN_ROLE_KEY,
  UploadSessionDetailSchema,
  UploadSessionSchema,
  type UploadSession,
} from '@zappyo/validation';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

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

  it('refuses a part number beyond the plan, folder uploads and video uploads for now', async () => {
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

    const folder = await send(testApp, actor, 'POST', '/v1/admin/upload-sessions', {
      purpose: 'GAME_BUILD',
      kind: 'FOLDER',
      gameId: game.id,
      fileName: 'my-game',
      manifest: [{ relativePath: 'index.html', sizeBytes: 10 }],
    });
    expect(folder.statusCode).toBe(422);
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
