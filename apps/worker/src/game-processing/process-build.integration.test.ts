/**
 * P2-BE-17: `process-build` against a real database, the local Garage and the local ClamAV. Each test
 * makes its own game, upload and build, so the tests do not depend on each other.
 */
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { lstat, mkdir, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { StorageError, storageKeys, type Storage } from '@zappyo/storage';
import {
  FIXTURE_NAMES,
  FIXTURES,
  fixtureBytes,
  gameHeaderSamples,
  godotSamplePath,
  eicarTestFile,
  createZip,
  minimalGameFiles,
  readZipDirectory,
  unitySampleFiles,
  unitySamplePath,
  type FixtureName,
} from '@zappyo/test-fixtures';
import {
  BuildErrorCodeSchema,
  DetectionDetailsSchema,
  PROCESS_BUILD,
  ProcessingLogSchema,
  ScanResultSchema,
  type BuildProcessingStage,
} from '@zappyo/validation';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { JobTimeoutError, type JobContext } from '#src/common/define-job.js';
import { createClamavClient, type ClamavClient } from '#src/security-scanning/clamav-client.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import {
  captureEmails,
  captureLogger,
  unusedClamav,
  unusedInternalApi,
  useTestStorage,
} from '#test/helpers/test-worker.js';

import { processBuild, processBuildJob, type ProcessBuildHooks } from './process-build.job.js';
import { configureRuntime } from './stages/configure.js';
import { STAGES, workFolderOf } from './work-folder.js';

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
const clamav = createClamavClient({ ...inject('clamav'), timeoutMs: 60_000 });
let tempDir = '';

beforeAll(async () => {
  tempDir = await mkdtemp(join(tmpdir(), 'zappyo-process-build-'));
});

afterAll(async () => {
  await rm(tempDir, { recursive: true, force: true });
});

interface RunOptions {
  attempt?: number;
  /** The worker's temp folder for this run; the file's shared one when left out. */
  tempDir?: string;
  signal?: AbortSignal;
  clamav?: ClamavClient;
  storage?: Storage;
  hooks?: ProcessBuildHooks;
}

function contextOf(options: RunOptions): JobContext {
  return {
    jobId: '1',
    attempt: options.attempt ?? 1,
    requestId: null,
    signal: options.signal ?? new AbortController().signal,
    logger: captureLogger().logger,
    database: database.client,
    email: captureEmails().transport,
    storage: options.storage ?? storage,
    clamav: options.clamav ?? clamav,
    tempDir: options.tempDir ?? tempDir,
    internalApi: unusedInternalApi(),
    website: null,
    now: () => new Date(),
  };
}

async function run(buildId: string, options: RunOptions = {}): Promise<void> {
  await processBuild(buildId, contextOf(options), options.hooks);
}

interface TestBuild {
  buildId: string;
  gameId: string;
  gameKey: string;
  uploadId: string;
  storagePrefix: string;
}

interface FolderFile {
  path: string;
  data: Buffer;
}

/** A game, a finished upload in quarantine and a `QUEUED` build, as the API leaves them. */
async function createBuild(
  upload:
    | { kind: 'ZIP'; archive: Buffer; declaredChecksumSha256?: string }
    | { kind: 'FOLDER'; files: FolderFile[] },
  options: { storeUpload?: boolean } = {},
): Promise<TestBuild> {
  const gameKey = `g${randomBytes(6).toString('hex')}`;
  const game = await database.client.game.create({
    data: {
      gameKey,
      slug: `game-${gameKey}`,
      title: 'Pipeline test',
      integrationMethod: 'ZIP_UPLOAD',
    },
  });
  const isZip = upload.kind === 'ZIP';
  const session = await database.client.uploadSession.create({
    data: {
      purpose: 'GAME_BUILD',
      kind: upload.kind,
      status: 'COMPLETED',
      gameId: game.id,
      storageKey: '',
      fileName: isZip ? 'game.zip' : 'game',
      createdByAdminId: await uploader(),
      declaredSizeBytes: BigInt(
        isZip
          ? upload.archive.length
          : upload.files.reduce((sum, file) => sum + file.data.length, 0),
      ),
      ...(isZip ? { declaredChecksumSha256: upload.declaredChecksumSha256 ?? null } : {}),
      ...(isZip
        ? {}
        : {
            manifest: upload.files.map((file) => ({
              relativePath: file.path,
              sizeBytes: file.data.length,
            })),
          }),
      expiresAt: new Date(Date.now() + 3_600_000),
      completedAt: new Date(),
    },
  });
  if (options.storeUpload !== false) {
    if (isZip) {
      await storage.putObject('quarantine', storageKeys.uploadArchive(session.id), upload.archive, {
        contentType: 'application/zip',
      });
    } else {
      for (const file of upload.files) {
        await storage.putObject(
          'quarantine',
          storageKeys.uploadFile(session.id, file.path),
          file.data,
          { contentType: 'application/octet-stream' },
        );
      }
    }
  }
  const build = await database.client.gameBuild.create({
    data: {
      gameId: game.id,
      versionNumber: 1,
      status: 'QUEUED',
      uploadSessionId: session.id,
      storagePrefix: '',
    },
  });
  const storagePrefix = storageKeys.buildPrefix(gameKey, build.id);
  await database.client.gameBuild.update({ where: { id: build.id }, data: { storagePrefix } });
  return { buildId: build.id, gameId: game.id, gameKey, uploadId: session.id, storagePrefix };
}

function zipBuild(name: FixtureName): Promise<TestBuild> {
  return createBuild({ kind: 'ZIP', archive: fixtureBytes(name) });
}

function buildRow(buildId: string) {
  return database.client.gameBuild.findUniqueOrThrow({ where: { id: buildId } });
}

async function keysUnder(bucket: 'games' | 'quarantine', prefix: string): Promise<string[]> {
  const keys: string[] = [];
  for await (const object of storage.listObjects(bucket, prefix)) {
    keys.push(object.key);
  }
  return keys.sort();
}

function workFolderExists(buildId: string): boolean {
  return existsSync(workFolderOf(tempDir, buildId).root);
}

/** A storage client that records every key written to the games bucket. */
function countingStorage(): { storage: Storage; gameWrites: string[] } {
  const gameWrites: string[] = [];
  return {
    gameWrites,
    storage: {
      ...storage,
      putObject(bucket, key, body, headers) {
        if (bucket === 'games') {
          gameWrites.push(key);
        }
        return storage.putObject(bucket, key, body, headers);
      },
    },
  };
}

class SimulatedCrash extends Error {}

function crashAfter(target: BuildProcessingStage): ProcessBuildHooks {
  return {
    afterStage(stage) {
      if (stage === target) {
        throw new SimulatedCrash(`crash after ${stage}`);
      }
    },
  };
}

async function expectReady(build: TestBuild): Promise<void> {
  const row = await buildRow(build.buildId);
  expect(row).toMatchObject({
    status: 'READY',
    progressPercent: 100,
    entryPoint: 'index.html',
    errorCode: null,
  });
  const stored = await keysUnder('games', build.storagePrefix);
  expect(stored).toContain(`${build.storagePrefix}index.html`);
  expect(row.fileCount).toBe(stored.length);
  expect(
    await storage.headObject('games', storageKeys.buildManifest(build.buildId)),
  ).not.toBeNull();
  expect(await keysUnder('quarantine', `uploads/${build.uploadId}/`)).toEqual([]);
  expect(workFolderExists(build.buildId)).toBe(false);
}

describe('process-build', { timeout: 120_000 }, () => {
  it('stores html5-minimal.zip with its headers, a manifest and the HTML5 engine', async () => {
    const build = await zipBuild('html5-minimal.zip');
    await run(build.buildId);

    await expectReady(build);
    const row = await buildRow(build.buildId);
    const files = minimalGameFiles();
    expect(row.fileCount).toBe(files.length);
    expect(row.detectedGameType).toBe('HTML5');
    expect(row.processedAt).not.toBeNull();
    expect(row.scanResult).toMatchObject({ malware: { status: 'CLEAN' } });
    const stages = stagesInLog(row.processingLog);
    expect(stages).toEqual(expect.arrayContaining([...STAGES]));

    const page = await storage.headObject('games', `${build.storagePrefix}index.html`);
    expect(page).toMatchObject({
      contentType: 'text/html; charset=utf-8',
      cacheControl: 'public, max-age=60',
    });
    expect(page?.metadata['checksum-sha256']).toMatch(/^[0-9a-f]{64}$/u);
    const script = files.find((file) => file.path.endsWith('.js'));
    expect(script).toBeDefined();
    const stored = await storage.headObject('games', `${build.storagePrefix}${script?.path ?? ''}`);
    expect(stored?.cacheControl).toBe('public, max-age=31536000, immutable');

    const runtime = await database.client.gameRuntimeConfig.findUnique({
      where: { gameId: build.gameId },
    });
    expect(runtime).not.toBeNull();
  });

  it('stores every header sample with the headers the table gives (P2-PL-04)', async () => {
    const build = await zipBuild('game-header-samples.zip');
    await run(build.buildId);
    await expectReady(build);
    for (const sample of gameHeaderSamples()) {
      const info = await storage.headObject('games', `${build.storagePrefix}${sample.path}`);
      expect({ path: sample.path, ...info }).toMatchObject({
        path: sample.path,
        contentType: sample.contentType,
        contentEncoding: sample.contentEncoding,
        cacheControl: sample.cacheControl,
      });
    }
  });

  const zipFixtures = FIXTURE_NAMES.filter((name) => FIXTURES[name].kind === 'zip');
  it.each(zipFixtures)('ends %s as the catalogue expects', async (name) => {
    const expected = FIXTURES[name].expected;
    const build = await zipBuild(name);
    await run(build.buildId);
    const row = await buildRow(build.buildId);
    if (expected.status === 'READY') {
      await expectReady(build);
      expect(row.entryPoint).toBe(expected.entryPoint);
      return;
    }
    expect(row).toMatchObject({
      status: expected.status,
      errorCode: expected.code,
      processingStage: expected.stage,
    });
    expect(row.errorMessage).not.toBe('');
    expect(await keysUnder('games', build.storagePrefix)).toEqual([]);
    expect(workFolderExists(build.buildId)).toBe(false);
    // A rejected upload is deleted; a failed one is kept so an admin can retry.
    const quarantine = await keysUnder('quarantine', `uploads/${build.uploadId}/`);
    expect(quarantine).toHaveLength(expected.status === 'REJECTED' ? 0 : 1);
  });

  /** The stored headers of the example builds' file types (kyp/backend/game-pipeline.md section 10). */
  const EXAMPLE_FILE_HEADERS: Record<string, { contentType: string; cacheControl: string }> = {
    '.html': { contentType: 'text/html; charset=utf-8', cacheControl: 'public, max-age=60' },
    '.js': { contentType: 'text/javascript', cacheControl: 'public, max-age=31536000, immutable' },
    '.css': { contentType: 'text/css', cacheControl: 'public, max-age=31536000, immutable' },
    '.svg': { contentType: 'image/svg+xml', cacheControl: 'public, max-age=31536000, immutable' },
  };

  // P2-BE-26: our real HTML5 Canvas and Phaser builds (P2-FE-12), each file stored with its headers.
  it.each([
    ['example-canvas-sdk.zip', 'HTML5', ['LIFECYCLE'], 6],
    ['example-canvas-plain.zip', 'HTML5', [], 5],
    ['example-phaser-sdk.zip', 'PHASER', ['LIFECYCLE'], 7],
    ['example-phaser-plain.zip', 'PHASER', [], 6],
  ] as const)(
    'detects the engine of %s, stores its files with their headers and suggests its runtime configuration',
    async (name, gameType, sdkCapabilities, fileCount) => {
      const build = await zipBuild(name);
      await run(build.buildId);
      await expectReady(build);
      expect((await buildRow(build.buildId)).detectedGameType).toBe(gameType);
      const stored = await keysUnder('games', build.storagePrefix);
      expect(stored).toHaveLength(fileCount);
      for (const key of stored) {
        const extension = key.slice(key.lastIndexOf('.'));
        const info = await storage.headObject('games', key);
        expect({ key, contentType: info?.contentType, cacheControl: info?.cacheControl }).toEqual({
          key,
          ...EXAMPLE_FILE_HEADERS[extension],
        });
        expect(info?.contentEncoding ?? null).toBeNull();
      }
      const runtime = await database.client.gameRuntimeConfig.findUniqueOrThrow({
        where: { gameId: build.gameId },
      });
      // The canvas example is 480 by 320; Phaser draws its canvas from code, so the default is kept.
      expect(runtime).toMatchObject({
        sdkCapabilities: [...sdkCapabilities],
        aspectRatio: gameType === 'HTML5' ? '3:2' : '16:9',
      });
    },
  );

  // P2-BE-26 / P2-PL-06: open-source engine samples (tests/fixtures/samples/README.md).
  const SAMPLE_FILE_HEADERS: Record<string, { contentType: string; cacheControl: string }> = {
    ...EXAMPLE_FILE_HEADERS,
    '.wasm': {
      contentType: 'application/wasm',
      cacheControl: 'public, max-age=31536000, immutable',
    },
    '.pck': {
      contentType: 'application/octet-stream',
      cacheControl: 'public, max-age=31536000, immutable',
    },
    '.png': { contentType: 'image/png', cacheControl: 'public, max-age=31536000, immutable' },
  };

  it.each([
    {
      sample: 'Three.js',
      archive: () => fixtureBytes('sample-threejs-cubes.zip'),
      gameType: 'THREEJS',
      fileCount: 4,
      evidence: [
        'lib/three.module.js is the Three.js library.',
        'lib/three.core.js holds the Three.js licence banner.',
        'game.js makes a Three.js renderer.',
      ],
    },
    {
      sample: 'PlayCanvas',
      archive: () => fixtureBytes('sample-playcanvas-orbs.zip'),
      gameType: 'PLAYCANVAS',
      fileCount: 3,
      evidence: ['lib/playcanvas.min.js is the PlayCanvas engine.'],
    },
    {
      sample: 'Godot',
      archive: () => readFileSync(godotSamplePath()),
      gameType: 'GODOT',
      fileCount: 9,
      evidence: [
        'index.pck is a Godot game pack.',
        'The entry page starts a Godot engine.',
        'index.wasm is the WebAssembly engine beside the game pack.',
      ],
    },
  ] as const)(
    'detects the $sample sample and stores its files with their headers',
    async ({ archive, gameType, fileCount, evidence }) => {
      const build = await createBuild({ kind: 'ZIP', archive: archive() });
      await run(build.buildId);
      await expectReady(build);
      const row = await buildRow(build.buildId);
      expect(row.detectedGameType).toBe(gameType);
      expect(row.detectionDetails).toMatchObject({ gameType });
      const details = row.detectionDetails;
      const found =
        typeof details === 'object' && details !== null && 'evidence' in details
          ? details.evidence
          : undefined;
      expect(found).toEqual(expect.arrayContaining([...evidence]));
      const stored = await keysUnder('games', build.storagePrefix);
      expect(stored).toHaveLength(fileCount);
      for (const key of stored) {
        const info = await storage.headObject('games', key);
        expect({ key, contentType: info?.contentType, cacheControl: info?.cacheControl }).toEqual({
          key,
          ...SAMPLE_FILE_HEADERS[key.slice(key.lastIndexOf('.'))],
        });
        expect(info?.contentEncoding ?? null).toBeNull();
      }
    },
  );

  // The Unity WebGL sample (decision 0023): a real Unity 6 build with Brotli compression, and its Gzip and
  // uncompressed variants re-packed from it. Compressed files are stored as they are, with their
  // `Content-Encoding` and the type of what is inside (kyp/backend/game-pipeline.md section 10), so the
  // browser unpacks them and Unity's loader never has to.
  it.each([
    { compression: 'brotli', encoding: 'br' },
    { compression: 'gzip', encoding: 'gzip' },
    { compression: 'uncompressed', encoding: null },
  ] as const)(
    'detects the $compression Unity sample, stores its files with the right encoding and suggests its memory',
    async ({ compression, encoding }) => {
      const files = unitySampleFiles(compression);
      const archive = readFileSync(unitySamplePath(compression));
      const build = await createBuild({ kind: 'ZIP', archive });
      await run(build.buildId);
      await expectReady(build);
      const row = await buildRow(build.buildId);
      expect(row).toMatchObject({ detectedGameType: 'UNITY_WEBGL', entryPoint: 'index.html' });
      const details = row.detectionDetails;
      const evidence: unknown =
        typeof details === 'object' && details !== null && 'evidence' in details
          ? details.evidence
          : undefined;
      expect(evidence).toEqual(
        expect.arrayContaining([
          `${files.loader} is a Unity loader.`,
          'The entry page starts a Unity instance.',
          `${files.framework} is a Unity framework file.`,
        ]),
      );

      const immutable = 'public, max-age=31536000, immutable';
      const expected = new Map<string, { contentType: string; encoding: string | null }>([
        [files.wasm, { contentType: 'application/wasm', encoding }],
        [files.framework, { contentType: 'text/javascript', encoding }],
        [files.data, { contentType: 'application/octet-stream', encoding }],
        [files.loader, { contentType: 'text/javascript', encoding: null }],
      ]);
      const stored = await keysUnder('games', build.storagePrefix);
      expect(stored).toHaveLength(files.count);
      for (const [path, file] of expected) {
        const info = await storage.headObject('games', `${build.storagePrefix}${path}`);
        expect({
          path,
          contentType: info?.contentType,
          encoding: info?.contentEncoding ?? null,
        }).toEqual({ path, ...file });
        // Pre-compressed files are also marked no-transform, so no proxy re-encodes them.
        expect(info?.cacheControl).toBe(
          file.encoding === null ? immutable : `${immutable}, no-transform`,
        );
      }

      // The memory hint is the size of the data and WebAssembly files as stored, in MB rounded up.
      const sizes = new Map(
        readZipDirectory(archive)?.map((entry) => [entry.path, entry.declaredSize]),
      );
      const bytes = (sizes.get(files.data) ?? 0) + (sizes.get(files.wasm) ?? 0);
      expect(bytes).toBeGreaterThan(0);
      expect(
        await database.client.gameRuntimeConfig.findUniqueOrThrow({
          where: { gameId: build.gameId },
        }),
      ).toMatchObject({ minMemoryMb: Math.ceil(bytes / (1024 * 1024)) });
    },
  );

  it('keeps the scan result of an infected archive', async () => {
    const build = await zipBuild('evil-eicar.zip');
    await run(build.buildId);
    const row = await buildRow(build.buildId);
    expect(row.scanResult).toMatchObject({ malware: { status: 'INFECTED' } });
  });

  it('processes a folder upload the same way, without its wrapping folder or OS leftovers', async () => {
    const files = minimalGameFiles().map((file) => ({
      path: `racing/${file.path}`,
      data: Buffer.from(file.data ?? ''),
    }));
    const build = await createBuild({
      kind: 'FOLDER',
      files: [...files, { path: 'racing/.DS_Store', data: Buffer.alloc(16) }],
    });
    await run(build.buildId);
    await expectReady(build);
    const stored = await keysUnder('games', build.storagePrefix);
    expect(stored).toEqual(
      minimalGameFiles()
        .map((file) => `${build.storagePrefix}${file.path}`)
        .sort(),
    );
    const log = JSON.stringify((await buildRow(build.buildId)).processingLog);
    expect(log).not.toContain('ARCHIVE_CHECK');
    expect(log).not.toContain('EXTRACT');
  });

  it('fails a folder file whose size is not the declared size', async () => {
    const build = await createBuild({
      kind: 'FOLDER',
      files: minimalGameFiles().map((file) => ({
        path: file.path,
        data: Buffer.from(file.data ?? ''),
      })),
    });
    await storage.putObject(
      'quarantine',
      storageKeys.uploadFile(build.uploadId, 'index.html'),
      'changed after the upload',
      { contentType: 'application/octet-stream' },
    );
    await run(build.buildId);
    expect(await buildRow(build.buildId)).toMatchObject({
      status: 'FAILED',
      errorCode: 'CHECKSUM_MISMATCH',
      processingStage: 'DOWNLOAD',
    });
  });

  it('fails an archive whose checksum is not the declared one', async () => {
    const build = await createBuild({
      kind: 'ZIP',
      archive: fixtureBytes('html5-minimal.zip'),
      declaredChecksumSha256: 'a'.repeat(64),
    });
    await run(build.buildId);
    expect(await buildRow(build.buildId)).toMatchObject({
      status: 'FAILED',
      errorCode: 'CHECKSUM_MISMATCH',
      processingStage: 'DOWNLOAD',
    });
  });

  it('fails a build whose upload is no longer in quarantine', async () => {
    const build = await createBuild(
      { kind: 'ZIP', archive: fixtureBytes('html5-minimal.zip') },
      { storeUpload: false },
    );
    await run(build.buildId);
    expect(await buildRow(build.buildId)).toMatchObject({
      status: 'FAILED',
      errorCode: 'STORAGE_UNAVAILABLE',
    });
  });

  it.each(STAGES)('resumes after a crash at the end of %s and ends READY', async (stage) => {
    const build = await zipBuild('html5-nested-root.zip');
    await expect(run(build.buildId, { hooks: crashAfter(stage) })).rejects.toThrow(SimulatedCrash);
    const crashed = await buildRow(build.buildId);
    expect(crashed.status).toMatch(stage === 'FINALIZE' ? /^READY$/u : /^(SCANNING|PROCESSING)$/u);
    // The archive is not needed once its files are out.
    const archiveKept = existsSync(workFolderOf(tempDir, build.buildId).archive);
    expect(archiveKept).toBe(STAGES.indexOf(stage) < STAGES.indexOf('EXTRACT'));
    await run(build.buildId, { attempt: 2 });
    await expectReady(build);
  });

  it('starts again from the download when the work folder was lost', async () => {
    const build = await zipBuild('html5-minimal.zip');
    await expect(run(build.buildId, { hooks: crashAfter('STORE') })).rejects.toThrow(
      SimulatedCrash,
    );
    await rm(workFolderOf(tempDir, build.buildId).root, { recursive: true, force: true });
    await run(build.buildId, { attempt: 2 });
    await expectReady(build);
    expect(JSON.stringify((await buildRow(build.buildId)).processingLog)).toContain(
      'Continuing from DOWNLOAD.',
    );
  });

  it('sends no file twice when STORE runs again', async () => {
    const build = await zipBuild('html5-minimal.zip');
    await expect(run(build.buildId, { hooks: crashAfter('STORE') })).rejects.toThrow(
      SimulatedCrash,
    );
    const counting = countingStorage();
    // Lose the stored list too, so STORE itself runs again.
    await rm(workFolderOf(tempDir, build.buildId).stored, { force: true });
    await run(build.buildId, { attempt: 2, storage: counting.storage });
    await expectReady(build);
    expect(counting.gameWrites).toEqual([storageKeys.buildManifest(build.buildId)]);
  });

  it('sends again a stored file whose size or headers no longer match', async () => {
    const build = await zipBuild('html5-minimal.zip');
    await expect(run(build.buildId, { hooks: crashAfter('STORE') })).rejects.toThrow(
      SimulatedCrash,
    );
    // A file whose bytes changed but whose metadata did not, as a half-written copy could leave it.
    const pageKey = `${build.storagePrefix}index.html`;
    const page = await storage.headObject('games', pageKey);
    await storage.putObject('games', pageKey, 'cut short', {
      contentType: page?.contentType ?? '',
      cacheControl: page?.cacheControl,
      metadata: page?.metadata,
    });
    const counting = countingStorage();
    await run(build.buildId, { attempt: 2, storage: counting.storage });
    expect(counting.gameWrites).toEqual([pageKey, storageKeys.buildManifest(build.buildId)]);

    // The game turned on cross-origin isolation: every file is stored again with the marker.
    const second = await zipBuild('html5-minimal.zip');
    await expect(run(second.buildId, { hooks: crashAfter('STORE') })).rejects.toThrow(
      SimulatedCrash,
    );
    await database.client.gameRuntimeConfig.update({
      where: { gameId: second.gameId },
      data: { isCrossOriginIsolated: true },
    });
    const recounted = countingStorage();
    await run(second.buildId, { attempt: 2, storage: recounted.storage });
    await expectReady(second);
    expect(recounted.gameWrites).toHaveLength(minimalGameFiles().length + 1);
    const isolated = await storage.headObject('games', `${second.storagePrefix}index.html`);
    expect(isolated?.metadata.isolation).toBe('on');
  });

  it('rewrites the headers at FINALIZE when isolation was turned on after STORE', async () => {
    const build = await zipBuild('html5-minimal.zip');
    await run(build.buildId, {
      hooks: {
        async afterStage(stage) {
          if (stage === 'STORE') {
            await database.client.gameRuntimeConfig.update({
              where: { gameId: build.gameId },
              data: { isCrossOriginIsolated: true },
            });
          }
        },
      },
    });
    await expectReady(build);
    const keys = await keysUnder('games', build.storagePrefix);
    for (const key of keys) {
      expect((await storage.headObject('games', key))?.metadata.isolation, key).toBe('on');
    }
    const log = ProcessingLogSchema.parse((await buildRow(build.buildId)).processingLog);
    expect(log.at(-1)?.message).toContain(
      `Headers rewritten for the new isolation setting (${String(keys.length)} files).`,
    );
  });

  it("uses the admin's entry point and engine", async () => {
    const build = await zipBuild('html5-no-index.zip');
    await database.client.gameBuild.update({
      where: { id: build.buildId },
      data: { entryPoint: 'menu.html', gameTypeOverride: 'UNITY_WEBGL' },
    });
    await run(build.buildId);
    const row = await buildRow(build.buildId);
    expect(row).toMatchObject({ status: 'READY', entryPoint: 'menu.html' });

    // CONFIGURE follows the override: a Unity build gets a memory hint from its data file.
    const unity = await createBuild({
      kind: 'ZIP',
      archive: createZip([
        ...minimalGameFiles(),
        { path: 'Build/game.data', data: randomBytes(1_572_864), method: 'store' },
      ]),
    });
    await database.client.gameBuild.update({
      where: { id: unity.buildId },
      data: { gameTypeOverride: 'UNITY_WEBGL' },
    });
    await run(unity.buildId);
    await expectReady(unity);
    expect(
      await database.client.gameRuntimeConfig.findUniqueOrThrow({
        where: { gameId: unity.gameId },
      }),
    ).toMatchObject({ minMemoryMb: 2 });
  });

  it('processes a failed build again after an override and a retry, as the API leaves it', async () => {
    const build = await zipBuild('html5-no-index.zip');
    await run(build.buildId);
    expect(await buildRow(build.buildId)).toMatchObject({
      status: 'FAILED',
      errorCode: 'ENTRY_POINT_NOT_FOUND',
    });
    // PATCH …/builds/{buildId} then POST …/retry (apps/api game-builds repository `requeue`).
    await database.client.gameBuild.update({
      where: { id: build.buildId },
      data: {
        entryPoint: 'game.html',
        status: 'QUEUED',
        processingStage: null,
        progressPercent: 0,
        errorCode: null,
        errorMessage: null,
        isCancelRequested: false,
      },
    });
    await run(build.buildId);
    expect(await buildRow(build.buildId)).toMatchObject({
      status: 'READY',
      entryPoint: 'game.html',
    });
    expect(await keysUnder('games', build.storagePrefix)).toContain(
      `${build.storagePrefix}game.html`,
    );
  });

  it('stores JSON columns that pass the build contract', async () => {
    const build = await zipBuild('game-header-samples.zip');
    await run(build.buildId);
    const row = await buildRow(build.buildId);
    expect(ProcessingLogSchema.safeParse(row.processingLog).success).toBe(true);
    expect(DetectionDetailsSchema.safeParse(row.detectionDetails).success).toBe(true);
    expect(ScanResultSchema.safeParse(row.scanResult).success).toBe(true);
    const failedBuild = await zipBuild('html5-no-index.zip');
    await run(failedBuild.buildId);
    const failedRow = await buildRow(failedBuild.buildId);
    expect(DetectionDetailsSchema.parse(failedRow.detectionDetails).entryPointCandidates).toEqual([
      'game.html',
      'menu.html',
    ]);
    expect(BuildErrorCodeSchema.safeParse(failedRow.errorCode).success).toBe(true);
  });

  it('ends a cancelled build FAILED / CANCELLED and removes what it stored', async () => {
    const build = await zipBuild('html5-minimal.zip');
    await run(build.buildId, {
      hooks: {
        async afterStage(stage) {
          if (stage === 'STORE') {
            expect(await keysUnder('games', build.storagePrefix)).not.toEqual([]);
            await database.client.gameBuild.update({
              where: { id: build.buildId },
              data: { isCancelRequested: true },
            });
          }
        },
      },
    });
    expect(await buildRow(build.buildId)).toMatchObject({
      status: 'FAILED',
      errorCode: 'CANCELLED',
    });
    expect(await keysUnder('games', build.storagePrefix)).toEqual([]);
    expect(await storage.headObject('games', storageKeys.buildManifest(build.buildId))).toBeNull();
    expect(workFolderExists(build.buildId)).toBe(false);
  });

  it('retries while ClamAV is down, never becomes READY, and fails at the last attempt', async () => {
    const build = await zipBuild('html5-minimal.zip');
    for (let attempt = 1; attempt < PROCESS_BUILD.attempts; attempt += 1) {
      await expect(run(build.buildId, { attempt, clamav: unusedClamav() })).rejects.toThrow();
      const row = await buildRow(build.buildId);
      expect(row.status).toBe('SCANNING');
      expect(row.processingStage).toBe('MALWARE_SCAN');
    }
    await expect(
      run(build.buildId, { attempt: PROCESS_BUILD.attempts, clamav: unusedClamav() }),
    ).rejects.toThrow();
    expect(await buildRow(build.buildId)).toMatchObject({
      status: 'FAILED',
      errorCode: 'SCAN_UNAVAILABLE',
    });
    expect(await keysUnder('quarantine', `uploads/${build.uploadId}/`)).toHaveLength(1);
  });

  it('leaves the build waiting when the worker shuts down, even at the last attempt', async () => {
    const build = await zipBuild('html5-minimal.zip');
    const shutdown = new AbortController();
    shutdown.abort(new Error('shutting down'));
    await expect(
      run(build.buildId, { attempt: PROCESS_BUILD.attempts, signal: shutdown.signal }),
    ).rejects.toThrow('shutting down');
    expect((await buildRow(build.buildId)).status).toBe('QUEUED');
  });

  it('ends a build that timed out on its last attempt FAILED / PROCESSING_TIMEOUT', async () => {
    const build = await zipBuild('html5-minimal.zip');
    const timeout = new AbortController();
    timeout.abort(new JobTimeoutError(PROCESS_BUILD.name, PROCESS_BUILD.timeoutMs));
    await expect(
      run(build.buildId, { attempt: PROCESS_BUILD.attempts, signal: timeout.signal }),
    ).rejects.toThrow(JobTimeoutError);
    expect(await buildRow(build.buildId)).toMatchObject({
      status: 'FAILED',
      errorCode: 'PROCESSING_TIMEOUT',
    });
  });

  it('does nothing when run again on a READY build', async () => {
    const build = await zipBuild('html5-minimal.zip');
    await run(build.buildId);
    const before = await buildRow(build.buildId);
    const counting = countingStorage();
    await run(build.buildId, { storage: counting.storage, clamav: unusedClamav() });
    const after = await buildRow(build.buildId);
    expect(after).toEqual(before);
    expect(counting.gameWrites).toEqual([]);
    await expectReady(build);
  });

  it('runs through the job definition with the payload the API queues', async () => {
    const build = await zipBuild('html5-minimal.zip');
    await processBuildJob.run(
      {
        id: '1',
        name: PROCESS_BUILD.name,
        data: { payload: { buildId: build.buildId }, requestId: null },
        attemptsMade: 0,
      },
      {
        logger: captureLogger().logger,
        database: database.client,
        email: captureEmails().transport,
        storage,
        clamav,
        tempDir,
        internalApi: unusedInternalApi(),
        website: null,
        now: () => new Date(),
      },
      new AbortController().signal,
    );
    await expectReady(build);
  });
});

describe('process-build edge cases', { timeout: 120_000 }, () => {
  it('does nothing for a build that no longer exists', async () => {
    await expect(run('0190f0f0-0000-7000-8000-00000000000a')).resolves.toBeUndefined();
  });

  it('fails a build with no ZIP or folder upload', async () => {
    const build = await zipBuild('html5-minimal.zip');
    await database.client.uploadSession.update({
      where: { id: build.uploadId },
      data: { kind: 'SINGLE_FILE' },
    });
    await run(build.buildId);
    expect(await buildRow(build.buildId)).toMatchObject({
      status: 'FAILED',
      errorCode: 'PROCESSING_ERROR',
    });
  });

  it('rejects an infected file in a folder upload, found by the per-file scan', async () => {
    const build = await createBuild({
      kind: 'FOLDER',
      files: [
        ...minimalGameFiles().map((file) => ({
          path: file.path,
          data: Buffer.from(file.data ?? ''),
        })),
        { path: 'eicar.com', data: eicarTestFile() },
      ],
    });
    await run(build.buildId);
    const row = await buildRow(build.buildId);
    expect(row).toMatchObject({
      status: 'REJECTED',
      errorCode: 'MALWARE_DETECTED',
      processingStage: 'FILE_CHECK',
    });
    expect(row.scanResult).toMatchObject({ malware: { status: 'INFECTED', path: 'eicar.com' } });
    expect(await keysUnder('quarantine', `uploads/${build.uploadId}/`)).toEqual([]);
  });

  it('retries while storage is down and fails STORAGE_UNAVAILABLE at the last attempt', async () => {
    const build = await zipBuild('html5-minimal.zip');
    const down: Storage = {
      ...storage,
      getObjectStream() {
        return Promise.reject(new StorageError('UNAVAILABLE', 'storage is down'));
      },
    };
    await expect(run(build.buildId, { storage: down })).rejects.toThrow(StorageError);
    expect((await buildRow(build.buildId)).status).toBe('SCANNING');
    await expect(
      run(build.buildId, { storage: down, attempt: PROCESS_BUILD.attempts }),
    ).rejects.toThrow(StorageError);
    expect(await buildRow(build.buildId)).toMatchObject({
      status: 'FAILED',
      errorCode: 'STORAGE_UNAVAILABLE',
    });
  });

  it('still ends the build when cleaning up after it fails', async () => {
    const build = await zipBuild('evil-php-inside.zip');
    const broken: Storage = {
      ...storage,
      deletePrefix() {
        return Promise.reject(new StorageError('UNAVAILABLE', 'storage is down'));
      },
    };
    await run(build.buildId, { storage: broken });
    expect(await buildRow(build.buildId)).toMatchObject({
      status: 'REJECTED',
      errorCode: 'UNSAFE_FILE_TYPE',
    });
  });

  it('uses the stored upload limits, and the defaults when the stored ones are broken', async () => {
    try {
      await database.client.siteSetting.upsert({
        where: { groupKey: 'uploads' },
        create: { groupKey: 'uploads', value: { maxFileCount: 2 } },
        update: { value: { maxFileCount: 2 } },
      });
      const limited = await zipBuild('html5-minimal.zip');
      await run(limited.buildId);
      expect(await buildRow(limited.buildId)).toMatchObject({
        status: 'REJECTED',
        errorCode: 'TOO_MANY_FILES',
      });

      await database.client.siteSetting.update({
        where: { groupKey: 'uploads' },
        data: { value: { maxFileCount: 0 } },
      });
      const fallback = await zipBuild('html5-minimal.zip');
      await run(fallback.buildId);
      await expectReady(fallback);
    } finally {
      await database.client.siteSetting.deleteMany({ where: { groupKey: 'uploads' } });
    }
  });
});

describe('configureRuntime', () => {
  const MIB = 1024 * 1024;
  const unityFiles = [{ path: 'Build/game.data', sizeBytes: 20 * MIB }];
  const view = {
    paths: [],
    entryHtml: '<canvas width="960" height="600"></canvas>',
    scripts: [],
  };

  async function newGame(): Promise<string> {
    const gameKey = `g${randomBytes(6).toString('hex')}`;
    const game = await database.client.game.create({
      data: {
        gameKey,
        slug: `game-${gameKey}`,
        title: 'Configure',
        integrationMethod: 'ZIP_UPLOAD',
      },
    });
    return game.id;
  }

  it('creates the runtime configuration with the suggestions when the game has none', async () => {
    const gameId = await newGame();
    const notes = await configureRuntime(database.client, {
      gameId,
      gameType: 'UNITY_WEBGL',
      files: unityFiles,
      build: view,
    });
    expect(
      await database.client.gameRuntimeConfig.findUniqueOrThrow({ where: { gameId } }),
    ).toMatchObject({ aspectRatio: '8:5', minMemoryMb: 20, isCrossOriginIsolated: false });
    expect(notes.join(' ')).toContain('8:5');
  });

  it('keeps every value the admin set, and fills only an empty memory hint', async () => {
    const gameId = await newGame();
    await database.client.gameRuntimeConfig.create({ data: { gameId, aspectRatio: '4:3' } });
    await configureRuntime(database.client, {
      gameId,
      gameType: 'UNITY_WEBGL',
      files: unityFiles,
      build: view,
    });
    expect(
      await database.client.gameRuntimeConfig.findUniqueOrThrow({ where: { gameId } }),
    ).toMatchObject({ aspectRatio: '4:3', minMemoryMb: 20 });

    await database.client.gameRuntimeConfig.update({
      where: { gameId },
      data: { minMemoryMb: 512 },
    });
    const notes = await configureRuntime(database.client, {
      gameId,
      gameType: 'UNITY_WEBGL',
      files: [{ path: 'Build/game.data', sizeBytes: 900 * MIB }],
      build: view,
    });
    expect(
      await database.client.gameRuntimeConfig.findUniqueOrThrow({ where: { gameId } }),
    ).toMatchObject({ aspectRatio: '4:3', minMemoryMb: 512 });
    expect(notes).toEqual(['Kept the runtime configuration the admin set.']);
  });

  it('suggests the LIFECYCLE capability for a build that loads the SDK, only when it creates the row', async () => {
    const gameId = await newGame();
    const withSdk = { ...view, paths: ['index.html', 'zappyo-sdk.js'] };
    const notes = await configureRuntime(database.client, {
      gameId,
      gameType: 'HTML5',
      files: [],
      build: withSdk,
    });
    expect(
      await database.client.gameRuntimeConfig.findUniqueOrThrow({ where: { gameId } }),
    ).toMatchObject({ sdkCapabilities: ['LIFECYCLE'] });
    expect(notes.join(' ')).toContain('LIFECYCLE');

    const adminSet = await newGame();
    await database.client.gameRuntimeConfig.create({
      data: { gameId: adminSet, sdkCapabilities: [] },
    });
    await configureRuntime(database.client, {
      gameId: adminSet,
      gameType: 'HTML5',
      files: [],
      build: withSdk,
    });
    expect(
      await database.client.gameRuntimeConfig.findUniqueOrThrow({ where: { gameId: adminSet } }),
    ).toMatchObject({ sdkCapabilities: [] });

    const withoutSdk = await newGame();
    await configureRuntime(database.client, {
      gameId: withoutSdk,
      gameType: 'HTML5',
      files: [],
      build: view,
    });
    expect(
      await database.client.gameRuntimeConfig.findUniqueOrThrow({ where: { gameId: withoutSdk } }),
    ).toMatchObject({ sdkCapabilities: [] });
  });

  it('notes, but never switches on, cross-origin isolation for SharedArrayBuffer', async () => {
    const gameId = await newGame();
    const notes = await configureRuntime(database.client, {
      gameId,
      gameType: 'HTML5',
      files: [],
      build: { ...view, scripts: [{ path: 'a.js', text: 'new SharedArrayBuffer(8)' }] },
    });
    expect(notes.join(' ')).toContain('SharedArrayBuffer');
    expect(
      await database.client.gameRuntimeConfig.findUniqueOrThrow({ where: { gameId } }),
    ).toMatchObject({ isCrossOriginIsolated: false, minMemoryMb: null });
  });
});

/** The stages named in a processing log. */
function stagesInLog(log: unknown): string[] {
  if (!Array.isArray(log)) {
    return [];
  }
  return log.flatMap((entry: unknown) =>
    typeof entry === 'object' &&
    entry !== null &&
    'stage' in entry &&
    typeof entry.stage === 'string'
      ? [entry.stage]
      : [],
  );
}

/** Every path under `folder`, relative to it, sorted. */
async function treeOf(folder: string): Promise<string[]> {
  const entries = await readdir(folder, { recursive: true });
  return entries.sort();
}

/** The bytes of every file under `folder`; a folder that does not exist (yet, or any more) holds 0. */
async function bytesUnder(folder: string): Promise<number> {
  let total = 0;
  const entries = await readdir(folder, { recursive: true, withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    if (entry.isFile()) {
      total += await lstat(join(entry.parentPath, entry.name)).then(
        (info) => info.size,
        () => 0,
      );
    }
  }
  return total;
}

describe('hostile fixtures against the pipeline (P8-BE-02)', { timeout: 120_000 }, () => {
  const hostileFixtures = FIXTURE_NAMES.filter(
    (name) => FIXTURES[name].kind === 'zip' && FIXTURES[name].expected.status !== 'READY',
  );

  it.each(hostileFixtures)(
    '%s never reaches READY and writes nothing outside its temp folder',
    async (name) => {
      // The worker's temp folder sits two levels down, so a path that climbs out of it would still land
      // inside the sandbox, where the test can see it.
      const sandbox = await mkdtemp(join(tmpdir(), 'zappyo-hostile-'));
      const workerTemp = join(sandbox, 'outer', 'worker-temp');
      await mkdir(workerTemp, { recursive: true });
      const build = await zipBuild(name);

      await run(build.buildId, { tempDir: workerTemp });

      const row = await buildRow(build.buildId);
      expect(row.status).not.toBe('READY');
      expect(row.status).toBe(FIXTURES[name].expected.status);
      // The job's own folder is gone, and nothing else appeared: not beside it, not above it.
      expect(await treeOf(sandbox)).toEqual([
        'outer',
        join('outer', 'worker-temp'),
        join('outer', 'worker-temp', 'builds'),
      ]);
      expect(existsSync('/tmp/zappyo-evil.txt')).toBe(false);
      expect(await keysUnder('games', build.storagePrefix)).toEqual([]);
      await rm(sandbox, { recursive: true, force: true });
    },
  );

  /** What one run used at most: memory above the start, and bytes in the worker's temp folder. */
  async function measure(name: FixtureName): Promise<{
    buildId: string;
    peakMemoryGrowth: number;
    peakTempBytes: number;
    archiveBytes: number;
  }> {
    const workerTemp = await mkdtemp(join(tmpdir(), 'zappyo-measured-'));
    const build = await zipBuild(name);
    const startMemory = process.memoryUsage().rss;
    let peakMemoryGrowth = 0;
    let peakTempBytes = 0;
    let sampling = true;
    const sampler = (async () => {
      while (sampling) {
        peakMemoryGrowth = Math.max(peakMemoryGrowth, process.memoryUsage().rss - startMemory);
        peakTempBytes = Math.max(peakTempBytes, await bytesUnder(workerTemp));
        await new Promise((resolve) => setTimeout(resolve, 2));
      }
    })();

    await run(build.buildId, { tempDir: workerTemp });

    sampling = false;
    await sampler;
    await rm(workerTemp, { recursive: true, force: true });
    return {
      buildId: build.buildId,
      peakMemoryGrowth,
      peakTempBytes,
      archiveBytes: fixtureBytes(name).length,
    };
  }

  it.for<[FixtureName, number]>([
    // Refused from its directory: never inflated at all.
    ['evil-zip-bomb.zip', 10 * 1024 * 1024],
    // Its directory looks safe, so extraction starts and stops at the declared 1 KB.
    ['evil-lying-sizes.zip', 4 * 1024 * 1024],
  ])(
    '%s stays within a small memory and temp-disk budget while it is refused',
    async ([name, inflatedBytes], { annotate }) => {
      const used = await measure(name);
      await annotate(
        `peak memory growth ${String(Math.round(used.peakMemoryGrowth / 1024))} KiB, peak temp ${String(used.peakTempBytes)} bytes, archive ${String(used.archiveBytes)} bytes`,
      );

      const row = await buildRow(used.buildId);
      expect(row.errorCode).toBe('ZIP_BOMB_SUSPECTED');
      // The temp folder held the downloaded archive and at most a few small files: never the inflated data.
      expect(used.peakTempBytes).toBeLessThan(used.archiveBytes + 64 * 1024);
      expect(used.peakTempBytes).toBeLessThan(inflatedBytes / 16);
      // Extraction streams, so memory stays flat as well (the numbers measured are in the test's annotation
      // and kyp/backend/game-pipeline.md section 6).
      expect(used.peakMemoryGrowth).toBeLessThan(64 * 1024 * 1024);
    },
  );
});
