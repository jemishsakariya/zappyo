/**
 * P2-BE-23: the build housekeeping jobs against a real database and the local Garage: `delete-build-files`,
 * `apply-build-headers`, `cleanup-upload-sessions` and `cleanup-temp-files`; and `delete-game-files`
 * (P2-BE-29). Each test makes its own game,
 * builds and uploads.
 *
 * The quarantine bucket is shared with the other test files, which run at the same time against databases
 * of their own. So the upload cleanup is tested in its parts, on this file's sessions only: the whole job
 * would delete the other files' uploads, which this file's database does not know.
 */
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { StorageError, storageKeys } from '@zappyo/storage';
import type { BuildStatus } from '@zappyo/validation';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { JobContext, JobDefinition } from '#src/common/define-job.js';
import {
  canDeleteUpload,
  expireOpenSessions,
  quarantineFolders,
  removeUnusedUploads,
} from '#src/maintenance/cleanup-upload-sessions.job.js';
import { cleanupTempFilesJob, STALE_AFTER_MS } from '#src/maintenance/cleanup-temp-files.job.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import {
  captureEmails,
  captureLogger,
  unusedClamav,
  unusedInternalApi,
  useTestStorage,
} from '#test/helpers/test-worker.js';

import { applyBuildHeadersJob } from './apply-build-headers.job.js';
import { HTML_CACHE, IMMUTABLE_CACHE } from './content-headers/index.js';
import { deleteBuildFilesJob } from './delete-build-files.job.js';
import { deleteGameFilesJob } from './delete-game-files.job.js';
import { manifestOf, writeManifest } from './stages/finalize.js';
import { workFolderOf } from './work-folder.js';

const database = useTestDatabase();

/** Every upload session has an owner (decision 0028 section 2): the tests' uploads belong to this admin. */
let uploaderId: string | undefined;
async function uploader(): Promise<string> {
  uploaderId ??= (
    await database.client.adminUser.create({
      data: {
        email: `uploader-${randomBytes(6).toString('hex')}@zappyo.test`,
        displayName: 'Uploader',
      },
    })
  ).id;
  return uploaderId;
}
const storage = useTestStorage();
let tempDir = '';

beforeAll(async () => {
  tempDir = await mkdtemp(join(tmpdir(), 'zappyo-housekeeping-'));
});

afterAll(async () => {
  await rm(tempDir, { recursive: true, force: true });
});

function contextOf() {
  const captured = captureLogger();
  const context: JobContext = {
    jobId: '1',
    attempt: 1,
    requestId: null,
    signal: new AbortController().signal,
    logger: captured.logger,
    database: database.client,
    email: captureEmails().transport,
    storage,
    clamav: unusedClamav(),
    tempDir,
    internalApi: unusedInternalApi(),
    website: null,
    now: () => new Date(),
  };
  return { context, lines: captured.lines };
}

/** Runs a job the way the worker does, with the context's services. */
async function runJob(
  job: { run: JobDefinition['run'] },
  name: string,
  payload: object,
  context: JobContext,
): Promise<void> {
  await job.run(
    { id: '1', name, data: { payload, requestId: null }, attemptsMade: 0 },
    context,
    new AbortController().signal,
  );
}

function unique(): string {
  return randomBytes(6).toString('hex');
}

async function keysUnder(bucket: 'games' | 'quarantine', prefix: string): Promise<string[]> {
  const keys: string[] = [];
  for await (const object of storage.listObjects(bucket, prefix)) {
    keys.push(object.key);
  }
  return keys.sort();
}

async function createGame(isCrossOriginIsolated = false) {
  const gameKey = `g${unique()}`;
  return database.client.game.create({
    data: {
      gameKey,
      slug: `game-${gameKey}`,
      title: 'Housekeeping',
      integrationMethod: 'ZIP_UPLOAD',
      runtimeConfig: { create: { isCrossOriginIsolated } },
    },
  });
}

interface StoredBuildOptions {
  status?: BuildStatus;
  versionNumber?: number;
  filesDeletedAt?: Date;
}

/** The files of a small game, with the type and encoding `STORE` would give them. */
const FILES = [
  {
    path: 'index.html',
    body: '<!doctype html><title>Game</title>',
    type: 'text/html; charset=utf-8',
  },
  { path: 'game.js', body: 'console.log(1)', type: 'text/javascript; charset=utf-8' },
  {
    path: 'Build/game.wasm.br',
    body: 'not really brotli',
    type: 'application/wasm',
    encoding: 'br',
  },
];

/**
 * A build as the pipeline leaves it: files stored with the non-isolated headers, a manifest, and an upload
 * in quarantine.
 */
async function createStoredBuild(
  game: { id: string; gameKey: string },
  options: StoredBuildOptions = {},
) {
  const session = await database.client.uploadSession.create({
    data: {
      purpose: 'GAME_BUILD',
      kind: 'ZIP',
      status: 'COMPLETED',
      gameId: game.id,
      storageKey: '',
      fileName: 'game.zip',
      declaredSizeBytes: 3n,
      createdByAdminId: await uploader(),
      expiresAt: new Date(Date.now() + 3_600_000),
      completedAt: new Date(),
    },
  });
  await storage.putObject('quarantine', storageKeys.uploadArchive(session.id), 'zip', {
    contentType: 'application/zip',
  });
  const build = await database.client.gameBuild.create({
    data: {
      gameId: game.id,
      versionNumber: options.versionNumber ?? 1,
      status: options.status ?? 'READY',
      uploadSessionId: session.id,
      storagePrefix: '',
      entryPoint: 'index.html',
      ...(options.filesDeletedAt === undefined ? {} : { filesDeletedAt: options.filesDeletedAt }),
    },
  });
  const storagePrefix = storageKeys.buildPrefix(game.gameKey, build.id);
  await database.client.gameBuild.update({ where: { id: build.id }, data: { storagePrefix } });
  const stored = [];
  for (const file of FILES) {
    const sha256 = `sha-${file.path}`;
    const isHtml = file.type.startsWith('text/html');
    const cache = isHtml ? HTML_CACHE : IMMUTABLE_CACHE;
    await storage.putObject(
      'games',
      storageKeys.buildFile(game.gameKey, build.id, file.path),
      file.body,
      {
        contentType: file.type,
        contentEncoding: file.encoding,
        cacheControl: file.encoding === undefined ? cache : `${cache}, no-transform`,
        metadata: { 'checksum-sha256': sha256 },
      },
    );
    stored.push({
      path: file.path,
      sizeBytes: file.body.length,
      sha256,
      contentType: file.type,
      contentEncoding: file.encoding ?? null,
    });
  }
  await writeManifest(
    storage,
    manifestOf(
      { buildId: build.id, gameId: game.id, gameKey: game.gameKey, entryPoint: 'index.html' },
      stored,
      new Date(),
    ),
  );
  return { buildId: build.id, uploadId: session.id, storagePrefix };
}

async function setIsolation(gameId: string, isCrossOriginIsolated: boolean) {
  await database.client.gameRuntimeConfig.update({
    where: { gameId },
    data: { isCrossOriginIsolated },
  });
}

describe('delete-build-files', () => {
  it('deletes the files, the manifest and the upload of a build marked deleted; the row stays', async () => {
    const game = await createGame();
    const kept = await createStoredBuild(game, { versionNumber: 1 });
    const build = await createStoredBuild(game, { versionNumber: 2, filesDeletedAt: new Date() });
    const { context, lines } = contextOf();

    await runJob(deleteBuildFilesJob, 'delete-build-files', { buildId: build.buildId }, context);

    expect(await keysUnder('games', build.storagePrefix)).toEqual([]);
    expect(await storage.headObject('games', storageKeys.buildManifest(build.buildId))).toBeNull();
    expect(await keysUnder('quarantine', `uploads/${build.uploadId}/`)).toEqual([]);
    expect(await database.client.gameBuild.count({ where: { id: build.buildId } })).toBe(1);
    expect(lines.some((line) => line.msg === 'build files deleted')).toBe(true);
    // The other build of the game keeps everything: the prefix ends with `/`.
    expect(await keysUnder('games', kept.storagePrefix)).toHaveLength(FILES.length);

    // Running it again is harmless.
    await runJob(
      deleteBuildFilesJob,
      'delete-build-files',
      { buildId: build.buildId },
      contextOf().context,
    );
  });

  it('keeps the files of the live build, even when it is marked deleted', async () => {
    const game = await createGame();
    const build = await createStoredBuild(game, { filesDeletedAt: new Date() });
    await database.client.game.update({
      where: { id: game.id },
      data: { activeBuildId: build.buildId },
    });
    const { context, lines } = contextOf();

    await runJob(deleteBuildFilesJob, 'delete-build-files', { buildId: build.buildId }, context);

    expect(await keysUnder('games', build.storagePrefix)).toHaveLength(FILES.length);
    expect(
      await storage.headObject('games', storageKeys.buildManifest(build.buildId)),
    ).not.toBeNull();
    expect(lines.find((line) => line.level === 'error')?.msg).toMatch(/live build/u);
  });

  it('keeps the files of a build that is not marked deleted, or is being processed', async () => {
    const game = await createGame();
    const notMarked = await createStoredBuild(game, { versionNumber: 1 });
    const processing = await createStoredBuild(game, {
      versionNumber: 2,
      status: 'PROCESSING',
      filesDeletedAt: new Date(),
    });

    await runJob(
      deleteBuildFilesJob,
      'delete-build-files',
      { buildId: notMarked.buildId },
      contextOf().context,
    );
    await runJob(
      deleteBuildFilesJob,
      'delete-build-files',
      { buildId: processing.buildId },
      contextOf().context,
    );

    expect(await keysUnder('games', notMarked.storagePrefix)).toHaveLength(FILES.length);
    expect(await keysUnder('games', processing.storagePrefix)).toHaveLength(FILES.length);
    expect(await keysUnder('quarantine', `uploads/${processing.uploadId}/`)).toHaveLength(1);
  });

  it('does nothing for a build that no longer exists', async () => {
    const { context, lines } = contextOf();
    await runJob(
      deleteBuildFilesJob,
      'delete-build-files',
      { buildId: '0190f0f0-0000-7000-8000-00000000000b' },
      context,
    );
    expect(lines.some((line) => String(line.msg).includes('no longer exists'))).toBe(true);
  });
});

describe('delete-game-files', () => {
  async function gameWithTwoBuilds() {
    const game = await createGame();
    const first = await createStoredBuild(game, { versionNumber: 1 });
    const second = await createStoredBuild(game, { versionNumber: 2 });
    const payload = {
      gameId: game.id,
      gameKey: game.gameKey,
      buildIds: [first.buildId, second.buildId],
    };
    return { game, builds: [first, second], payload };
  }

  it('keeps every file while the game row exists, and tries again later', async () => {
    const { game, builds, payload } = await gameWithTwoBuilds();

    await expect(
      runJob(deleteGameFilesJob, 'delete-game-files', payload, contextOf().context),
    ).rejects.toThrow(/still exists/u);

    expect(await keysUnder('games', `games/${game.gameKey}/`)).toHaveLength(2 * FILES.length);
    for (const build of builds) {
      expect(
        await storage.headObject('games', storageKeys.buildManifest(build.buildId)),
      ).not.toBeNull();
    }
  });

  it('deletes the game folder and every manifest once the row is gone; other games keep theirs', async () => {
    const { game, builds, payload } = await gameWithTwoBuilds();
    // A game whose key starts with the same letters: the folder ends with `/`.
    const neighbour = await database.client.game.create({
      data: {
        gameKey: `${game.gameKey}x`,
        slug: `game-${game.gameKey}x`,
        title: 'Neighbour',
        integrationMethod: 'ZIP_UPLOAD',
      },
    });
    const kept = await createStoredBuild(neighbour);
    await database.client.game.delete({ where: { id: game.id } });
    const { context, lines } = contextOf();

    await runJob(deleteGameFilesJob, 'delete-game-files', payload, context);

    expect(await keysUnder('games', `games/${game.gameKey}/`)).toEqual([]);
    for (const build of builds) {
      expect(
        await storage.headObject('games', storageKeys.buildManifest(build.buildId)),
      ).toBeNull();
    }
    expect(lines.some((line) => line.msg === 'game files deleted')).toBe(true);
    expect(await keysUnder('games', kept.storagePrefix)).toHaveLength(FILES.length);
    expect(
      await storage.headObject('games', storageKeys.buildManifest(kept.buildId)),
    ).not.toBeNull();

    // The uploads went with the row, so the upload cleanup now deletes their folders.
    const uploads = new Set(builds.map((build) => build.uploadId));
    expect(await removeUnusedUploads(contextOf().context, uploads, new Date())).toBe(2);
    for (const build of builds) {
      expect(await keysUnder('quarantine', `uploads/${build.uploadId}/`)).toEqual([]);
    }

    // Running it again is harmless.
    await runJob(deleteGameFilesJob, 'delete-game-files', payload, contextOf().context);
  });

  it('keeps the files when another game now has the same key', async () => {
    const { game, payload } = await gameWithTwoBuilds();
    await database.client.game.delete({ where: { id: game.id } });
    await database.client.game.create({
      data: {
        gameKey: game.gameKey,
        slug: `again-${game.gameKey}`,
        title: 'Same key',
        integrationMethod: 'ZIP_UPLOAD',
      },
    });
    const { context, lines } = contextOf();

    await runJob(deleteGameFilesJob, 'delete-game-files', payload, context);

    expect(await keysUnder('games', `games/${game.gameKey}/`)).toHaveLength(2 * FILES.length);
    expect(lines.find((line) => line.level === 'error')?.msg).toMatch(/another game/u);
  });
});

describe('apply-build-headers', () => {
  it('rewrites every file with the isolation marker, keeping its type, encoding and checksum', async () => {
    const game = await createGame();
    const build = await createStoredBuild(game);
    await setIsolation(game.id, true);
    const { context, lines } = contextOf();

    await runJob(applyBuildHeadersJob, 'apply-build-headers', { buildId: build.buildId }, context);

    for (const file of FILES) {
      const head = await storage.headObject(
        'games',
        storageKeys.buildFile(game.gameKey, build.buildId, file.path),
      );
      expect(head, file.path).toMatchObject({
        contentType: file.type,
        contentEncoding: file.encoding,
        size: file.body.length,
        metadata: { isolation: 'on', 'checksum-sha256': `sha-${file.path}` },
      });
    }
    const html = await storage.headObject(
      'games',
      storageKeys.buildFile(game.gameKey, build.buildId, 'index.html'),
    );
    expect(html?.cacheControl).toBe(HTML_CACHE);
    const wasm = await storage.headObject(
      'games',
      storageKeys.buildFile(game.gameKey, build.buildId, 'Build/game.wasm.br'),
    );
    expect(wasm?.cacheControl).toBe(`${IMMUTABLE_CACHE}, no-transform`);
    expect(
      lines.find((line) => String(line.msg).startsWith('build headers applied')),
    ).toMatchObject({
      rewritten: FILES.length,
    });
  });

  it('is safe to run twice, and turning isolation off removes the marker', async () => {
    const game = await createGame(true);
    const build = await createStoredBuild(game);
    await runJob(
      applyBuildHeadersJob,
      'apply-build-headers',
      { buildId: build.buildId },
      contextOf().context,
    );
    const again = contextOf();
    await runJob(
      applyBuildHeadersJob,
      'apply-build-headers',
      { buildId: build.buildId },
      again.context,
    );
    expect(
      again.lines.find((line) => String(line.msg).startsWith('build headers applied')),
    ).toMatchObject({ rewritten: 0 });

    await setIsolation(game.id, false);
    await runJob(
      applyBuildHeadersJob,
      'apply-build-headers',
      { buildId: build.buildId },
      contextOf().context,
    );
    const page = await storage.headObject(
      'games',
      storageKeys.buildFile(game.gameKey, build.buildId, 'index.html'),
    );
    expect(page?.metadata.isolation).toBeUndefined();
    expect(page?.metadata['checksum-sha256']).toBe('sha-index.html');
  });

  it('applies the setting again when it changes during the rewrite', async () => {
    const game = await createGame();
    const build = await createStoredBuild(game);
    await setIsolation(game.id, true);
    const { context, lines } = contextOf();
    let isFirstCopy = true;
    const switching: JobContext = {
      ...context,
      storage: {
        ...storage,
        async copyObject(source, target, headers) {
          await storage.copyObject(source, target, headers);
          if (isFirstCopy) {
            isFirstCopy = false;
            await setIsolation(game.id, false);
          }
        },
      },
    };

    await runJob(
      applyBuildHeadersJob,
      'apply-build-headers',
      { buildId: build.buildId },
      switching,
    );

    const page = await storage.headObject(
      'games',
      storageKeys.buildFile(game.gameKey, build.buildId, 'index.html'),
    );
    expect(page?.metadata.isolation).toBeUndefined();
    expect(lines.some((line) => String(line.msg).includes('changed during the rewrite'))).toBe(
      true,
    );
  });

  it('retries while the build is processed, and skips builds with no stored files', async () => {
    const game = await createGame(true);
    const processing = await createStoredBuild(game, { versionNumber: 1, status: 'PROCESSING' });
    await expect(
      runJob(
        applyBuildHeadersJob,
        'apply-build-headers',
        { buildId: processing.buildId },
        contextOf().context,
      ),
    ).rejects.toThrow(/still being processed/u);

    const failed = await createStoredBuild(game, { versionNumber: 2, status: 'FAILED' });
    const deleted = await createStoredBuild(game, {
      versionNumber: 3,
      filesDeletedAt: new Date(),
    });
    for (const build of [failed, deleted]) {
      await runJob(
        applyBuildHeadersJob,
        'apply-build-headers',
        { buildId: build.buildId },
        contextOf().context,
      );
      const page = await storage.headObject(
        'games',
        storageKeys.buildFile(game.gameKey, build.buildId, 'index.html'),
      );
      expect(page?.metadata.isolation).toBeUndefined();
    }
  });

  it('fails, to be retried, when a ready build has lost its manifest', async () => {
    const game = await createGame(true);
    const build = await createStoredBuild(game);
    await storage.deleteObject('games', storageKeys.buildManifest(build.buildId));
    await expect(
      runJob(
        applyBuildHeadersJob,
        'apply-build-headers',
        { buildId: build.buildId },
        contextOf().context,
      ),
    ).rejects.toThrow(/manifest/u);
  });
});

describe('cleanup-upload-sessions', () => {
  async function createSession(data: {
    status: 'OPEN' | 'COMPLETED' | 'ABORTED' | 'EXPIRED';
    expiresAt: Date;
    multipart?: boolean;
  }) {
    const game = await createGame();
    const session = await database.client.uploadSession.create({
      data: {
        purpose: 'GAME_BUILD',
        kind: 'ZIP',
        status: data.status,
        gameId: game.id,
        storageKey: '',
        fileName: 'game.zip',
        declaredSizeBytes: 10n,
        createdByAdminId: await uploader(),
        expiresAt: data.expiresAt,
      },
    });
    const key = storageKeys.uploadArchive(session.id);
    await database.client.uploadSession.update({
      where: { id: session.id },
      data: { storageKey: key },
    });
    if (data.multipart === true) {
      const uploadId = await storage.startMultipartUpload('quarantine', key, {
        contentType: 'application/zip',
      });
      const url = await storage.signUploadPart('quarantine', key, uploadId, 1);
      const sent = await fetch(url, { method: 'PUT', body: Buffer.alloc(16) });
      expect(sent.ok).toBe(true);
      await database.client.uploadSession.update({
        where: { id: session.id },
        data: { multipartUploadId: uploadId },
      });
      return { ...session, gameId: game.id, key, uploadId };
    }
    await storage.putObject('quarantine', key, 'zip', { contentType: 'application/zip' });
    return { ...session, gameId: game.id, key, uploadId: null };
  }

  const PAST = () => new Date(Date.now() - 60_000);
  const FUTURE = () => new Date(Date.now() + 3_600_000);

  it('aborts an expired open upload, deletes what arrived and marks it EXPIRED', async () => {
    const expired = await createSession({ status: 'OPEN', expiresAt: PAST(), multipart: true });
    const open = await createSession({ status: 'OPEN', expiresAt: FUTURE(), multipart: true });

    expect(await expireOpenSessions(contextOf().context, new Date())).toBeGreaterThanOrEqual(1);

    const row = await database.client.uploadSession.findUniqueOrThrow({
      where: { id: expired.id },
    });
    expect(row.status).toBe('EXPIRED');
    const error = await storage
      .listUploadedParts('quarantine', expired.key, expired.uploadId ?? '')
      .then(() => null)
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(StorageError);
    expect(error instanceof StorageError ? error.code : null).toBe('NOT_FOUND');

    // The open one is untouched and still takes parts.
    expect(
      (await database.client.uploadSession.findUniqueOrThrow({ where: { id: open.id } })).status,
    ).toBe('OPEN');
    expect(
      await storage.listUploadedParts('quarantine', open.key, open.uploadId ?? ''),
    ).toHaveLength(1);

    // A second run finds nothing more, even though the multipart upload is already gone.
    expect(await expireOpenSessions(contextOf().context, new Date())).toBe(0);
  });

  it('deletes the quarantine folders nothing will read again, and keeps the others', async () => {
    const aborted = await createSession({ status: 'ABORTED', expiresAt: FUTURE() });
    const expired = await createSession({ status: 'EXPIRED', expiresAt: PAST() });
    const doneReady = await createSession({ status: 'COMPLETED', expiresAt: PAST() });
    const doneQueued = await createSession({ status: 'COMPLETED', expiresAt: PAST() });
    const doneRecent = await createSession({ status: 'COMPLETED', expiresAt: FUTURE() });
    const open = await createSession({ status: 'OPEN', expiresAt: FUTURE() });
    for (const [session, status] of [
      [doneReady, 'READY'],
      [doneQueued, 'QUEUED'],
      [doneRecent, 'FAILED'],
    ] as const) {
      await database.client.gameBuild.create({
        data: {
          gameId: session.gameId,
          versionNumber: 1,
          status,
          uploadSessionId: session.id,
          storagePrefix: '',
        },
      });
    }
    // Files of a session this database never had.
    const unknownId = '0190f0f0-0000-7000-8000-00000000000c';
    await storage.putObject('quarantine', storageKeys.uploadArchive(unknownId), 'zip', {
      contentType: 'application/zip',
    });
    const ids = new Set(
      [aborted, expired, doneReady, doneQueued, doneRecent, open]
        .map((session) => session.id)
        .concat(unknownId),
    );

    // A folder whose name is not an upload id is never read as one (the keys helper would refuse it).
    const strayFolder = '-'.repeat(36);
    await storage.putObject('quarantine', `uploads/${strayFolder}/stray`, 'x', {
      contentType: 'text/plain',
    });

    // The listing finds this file's folders, and skips the stray one.
    const listed = await quarantineFolders(storage, 100_000);
    for (const id of ids) {
      expect(listed.has(id), id).toBe(true);
    }
    expect(listed.has(strayFolder)).toBe(false);

    expect(await removeUnusedUploads(contextOf().context, ids, new Date())).toBe(4);
    for (const id of [aborted.id, expired.id, doneReady.id, unknownId]) {
      expect(await keysUnder('quarantine', `uploads/${id}/`), id).toEqual([]);
    }
    for (const id of [doneQueued.id, doneRecent.id, open.id]) {
      expect(await keysUnder('quarantine', `uploads/${id}/`), id).toHaveLength(1);
    }
    await storage.deleteObject('quarantine', `uploads/${strayFolder}/stray`);
  });

  it('decides by status, lifetime and the build', () => {
    const now = new Date('2026-12-06T12:00:00Z');
    const past = new Date('2026-12-06T11:00:00Z');
    const future = new Date('2026-12-06T13:00:00Z');
    expect(canDeleteUpload(null, now)).toBe(true);
    expect(canDeleteUpload({ status: 'ABORTED', expiresAt: future, build: null }, now)).toBe(true);
    expect(canDeleteUpload({ status: 'EXPIRED', expiresAt: future, build: null }, now)).toBe(true);
    expect(canDeleteUpload({ status: 'OPEN', expiresAt: past, build: null }, now)).toBe(false);
    expect(canDeleteUpload({ status: 'COMPLETED', expiresAt: now, build: null }, now)).toBe(false);
    expect(canDeleteUpload({ status: 'COMPLETED', expiresAt: past, build: null }, now)).toBe(true);
    for (const status of ['QUEUED', 'SCANNING', 'PROCESSING']) {
      expect(
        canDeleteUpload({ status: 'COMPLETED', expiresAt: past, build: { status } }, now),
        status,
      ).toBe(false);
    }
    for (const status of ['READY', 'FAILED', 'REJECTED']) {
      expect(
        canDeleteUpload({ status: 'COMPLETED', expiresAt: past, build: { status } }, now),
        status,
      ).toBe(true);
    }
  });

  it('keeps a submission’s completed upload until the submission’s own jobs delete it', () => {
    const now = new Date('2026-12-16T12:00:00Z');
    const past = new Date('2026-12-16T11:00:00Z');
    const submissionId = '0193f0a0-0000-7000-8000-000000000001';
    expect(
      canDeleteUpload({ status: 'COMPLETED', expiresAt: past, build: null, submissionId }, now),
    ).toBe(false);
    // An open submission upload that ran out of time is still cleaned up.
    expect(
      canDeleteUpload({ status: 'EXPIRED', expiresAt: past, build: null, submissionId }, now),
    ).toBe(true);
    // Once a conversion made a build from it, the build's rules apply.
    expect(
      canDeleteUpload(
        { status: 'COMPLETED', expiresAt: past, build: { status: 'READY' }, submissionId },
        now,
      ),
    ).toBe(true);
  });
});

describe('cleanup-temp-files', () => {
  async function workFolder(name: string, ageMs: number): Promise<string> {
    const root = join(tempDir, 'builds', name);
    await mkdir(join(root, 'files'), { recursive: true });
    await writeFile(join(root, 'upload.zip'), 'zip');
    const time = new Date(Date.now() - ageMs);
    await utimes(root, time, time);
    return root;
  }

  it('removes old folders of ended, unknown or misnamed builds, and keeps the rest', async () => {
    const game = await createGame();
    const ended = await createStoredBuild(game, { versionNumber: 1, status: 'FAILED' });
    const running = await createStoredBuild(game, { versionNumber: 2, status: 'PROCESSING' });
    const recent = await createStoredBuild(game, { versionNumber: 3, status: 'READY' });
    const old = STALE_AFTER_MS + 60_000;
    const endedFolder = await workFolder(ended.buildId, old);
    const runningFolder = await workFolder(running.buildId, old);
    const recentFolder = await workFolder(recent.buildId, 60_000);
    const unknownFolder = await workFolder('0190f0f0-0000-7000-8000-00000000000d', old);
    const misnamedFolder = await workFolder('not-a-build', old);
    const { context, lines } = contextOf();

    await runJob(cleanupTempFilesJob, 'cleanup-temp-files', {}, context);

    expect(existsSync(endedFolder)).toBe(false);
    expect(existsSync(unknownFolder)).toBe(false);
    expect(existsSync(misnamedFolder)).toBe(false);
    expect(existsSync(runningFolder)).toBe(true);
    expect(existsSync(recentFolder)).toBe(true);
    expect(workFolderOf(tempDir, running.buildId).root).toBe(runningFolder);
    expect(lines.find((line) => line.msg === 'temp folders cleaned up')).toMatchObject({
      removed: 3,
    });
  });

  it('does nothing when the worker never made a work folder', async () => {
    const empty = await mkdtemp(join(tmpdir(), 'zappyo-housekeeping-empty-'));
    try {
      const { context, lines } = contextOf();
      await runJob(cleanupTempFilesJob, 'cleanup-temp-files', {}, { ...context, tempDir: empty });
      expect(lines.find((line) => line.msg === 'temp folders cleaned up')).toMatchObject({
        removed: 0,
      });
    } finally {
      await rm(empty, { recursive: true, force: true });
    }
  });
});
