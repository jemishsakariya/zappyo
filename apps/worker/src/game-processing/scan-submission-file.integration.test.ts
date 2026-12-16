/**
 * P6-BE-06: `scan-submission-file` against a real database, the local Garage and the local ClamAV. Each test
 * makes its own developer, submission, upload and file. The API's finish call is recorded, not made.
 */
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { storageKeys } from '@zappyo/storage';
import {
  createZip,
  eicarTestFile,
  FIXTURE_NAMES,
  FIXTURES,
  fixtureBytes,
  minimalGameFiles,
  type FixtureName,
} from '@zappyo/test-fixtures';
import {
  IdSchema,
  SubmissionFileScanResultSchema,
  type SubmissionFileRole,
  type SubmissionStatus,
} from '@zappyo/validation';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import type { JobContext } from '#src/common/define-job.js';
import type { InternalApi } from '#src/common/internal-api.js';
import { createClamavClient } from '#src/security-scanning/clamav-client.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import {
  captureEmails,
  captureLogger,
  unusedInternalApi,
  useTestStorage,
} from '#test/helpers/test-worker.js';

import { scanSubmissionFile } from './scan-submission-file.job.js';
import { workFolderOf } from './work-folder.js';

const database = useTestDatabase();
const storage = useTestStorage();
const clamav = createClamavClient({ ...inject('clamav'), timeoutMs: 60_000 });
let tempDir = '';

beforeAll(async () => {
  tempDir = await mkdtemp(join(tmpdir(), 'zappyo-scan-submission-'));
});

afterAll(async () => {
  await rm(tempDir, { recursive: true, force: true });
});

/** The finish calls the job made, by submission id. */
function recordingApi(): { api: InternalApi; finished: string[] } {
  const finished: string[] = [];
  return {
    finished,
    api: {
      ...unusedInternalApi(),
      submissionScanFinished: async (submissionId) => {
        finished.push(submissionId);
        return Promise.resolve({ submissionId, status: 'SCANNING' as const });
      },
    },
  };
}

function contextOf(api: InternalApi, attempt = 1): JobContext {
  return {
    jobId: '1',
    attempt,
    requestId: null,
    signal: new AbortController().signal,
    logger: captureLogger().logger,
    database: database.client,
    email: captureEmails().transport,
    storage,
    clamav,
    tempDir,
    internalApi: api,
    website: null,
    now: () => new Date(),
  };
}

interface TestFile {
  fileId: string;
  submissionId: string;
  uploadSessionId: string;
}

/** A `SCANNING` submission with one uploaded file in quarantine, as the API leaves it. */
async function createFile(
  role: SubmissionFileRole,
  body: Buffer,
  options: { status?: SubmissionStatus; mimeType?: string } = {},
): Promise<TestFile> {
  const developer = await database.client.developer.create({
    data: { name: 'Tiny Owl Games', email: `owl-${randomBytes(6).toString('hex')}@example.com` },
  });
  const submission = await database.client.gameSubmission.create({
    data: {
      developerId: developer.id,
      gameTitle: 'Owl Run',
      description: 'A small runner game about an owl.',
      gameType: 'HTML5',
      hasDistributionRights: true,
      acceptedTermsAt: new Date(),
      acceptedTermsVersion: 'developer-terms@r1',
      idempotencyKey: randomUUID(),
      status: options.status ?? 'SCANNING',
    },
  });
  const isZip = role === 'GAME_ZIP';
  const sessionId = randomUUID();
  const storageKey = isZip
    ? storageKeys.uploadArchive(sessionId)
    : storageKeys.uploadFile(sessionId, 'original');
  await database.client.uploadSession.create({
    data: {
      id: sessionId,
      purpose: 'SUBMISSION_FILE',
      kind: isZip ? 'ZIP' : 'SINGLE_FILE',
      status: 'COMPLETED',
      storageKey,
      fileName: isZip ? 'game.zip' : 'icon.png',
      declaredSizeBytes: BigInt(body.length),
      submissionId: submission.id,
      submissionFileRole: role,
      expiresAt: new Date(Date.now() + 3_600_000),
      completedAt: new Date(),
    },
  });
  await storage.putObject('quarantine', storageKey, body, {
    contentType: options.mimeType ?? (isZip ? 'application/zip' : 'image/png'),
  });
  const file = await database.client.submissionFile.create({
    data: {
      submissionId: submission.id,
      role,
      uploadSessionId: sessionId,
      storageKey,
      fileName: isZip ? 'game.zip' : 'icon.png',
      sizeBytes: BigInt(body.length),
      mimeType: isZip ? null : (options.mimeType ?? 'image/png'),
    },
  });
  return { fileId: file.id, submissionId: submission.id, uploadSessionId: sessionId };
}

async function fileRow(fileId: string) {
  return database.client.submissionFile.findUniqueOrThrow({ where: { id: fileId } });
}

async function keysUnder(bucket: 'games' | 'quarantine', prefix: string): Promise<string[]> {
  const keys: string[] = [];
  for await (const object of storage.listObjects(bucket, prefix)) {
    keys.push(object.key);
  }
  return keys.sort();
}

async function png(width: number, height: number): Promise<Buffer> {
  return sharp({
    create: { width, height, channels: 3, background: { r: 30, g: 120, b: 200 } },
  })
    .png()
    .toBuffer();
}

describe('scan-submission-file: game ZIPs', () => {
  it('ends a clean ZIP CLEAN with a private preview build under submissions/', async () => {
    const test = await createFile('GAME_ZIP', createZip(minimalGameFiles()));
    const { api, finished } = recordingApi();
    await scanSubmissionFile(test.fileId, contextOf(api));

    const row = await fileRow(test.fileId);
    expect(row).toMatchObject({
      scanStatus: 'CLEAN',
      previewStatus: 'READY',
      previewEntryPoint: 'index.html',
      previewEngine: 'HTML5',
    });
    const result = SubmissionFileScanResultSchema.parse(row.scanResult);
    expect(result.problem).toBeNull();
    expect(result.checks?.malware.status).toBe('CLEAN');
    expect(result.fileCount).toBe(minimalGameFiles().length);
    expect(result.previewRuntimeConfig).toMatchObject({ isCrossOriginIsolated: false });
    // A v7 id like every other: the API's preview check refuses any other kind.
    expect(IdSchema.safeParse(row.previewBuildId).success).toBe(true);
    const prefix = storageKeys.submissionBuildPrefix(test.submissionId, row.previewBuildId ?? '');
    expect(await keysUnder('games', prefix)).toHaveLength(minimalGameFiles().length);
    // Nothing of a submission is ever stored where a game host can serve it.
    expect(await keysUnder('games', `games/`)).not.toEqual(
      expect.arrayContaining([expect.stringContaining(test.submissionId)]),
    );
    // The upload stays in quarantine: a conversion builds the game from it.
    expect(await keysUnder('quarantine', storageKeys.uploadPrefix(test.uploadSessionId))).toEqual([
      storageKeys.uploadArchive(test.uploadSessionId),
    ]);
    expect(finished).toEqual([test.submissionId]);
    expect(existsSync(workFolderOf(tempDir, test.fileId).root)).toBe(false);
  });

  it('does nothing the second time, apart from telling the API again', async () => {
    const test = await createFile('GAME_ZIP', createZip(minimalGameFiles()));
    const { api, finished } = recordingApi();
    await scanSubmissionFile(test.fileId, contextOf(api));
    const first = await fileRow(test.fileId);
    const prefix = storageKeys.submissionBuildPrefix(test.submissionId, first.previewBuildId ?? '');
    const keys = await keysUnder('games', prefix);

    await scanSubmissionFile(test.fileId, contextOf(api));
    const second = await fileRow(test.fileId);
    expect(second.updatedAt).toEqual(first.updatedAt);
    expect(second.scanResult).toEqual(first.scanResult);
    expect(await keysUnder('games', prefix)).toEqual(keys);
    expect(finished).toEqual([test.submissionId, test.submissionId]);
  });

  const zipFixtures = FIXTURE_NAMES.filter((name) => FIXTURES[name].kind === 'zip');
  it.each(zipFixtures)(
    'scans %s as the catalogue expects, never previewable unless safe',
    async (name: FixtureName) => {
      const expected = FIXTURES[name].expected;
      const test = await createFile('GAME_ZIP', fixtureBytes(name));
      const { api } = recordingApi();
      await scanSubmissionFile(test.fileId, contextOf(api));
      const row = await fileRow(test.fileId);
      const result = SubmissionFileScanResultSchema.parse(row.scanResult);
      const prefix = storageKeys.submissionPrefix(test.submissionId);
      if (expected.status === 'READY') {
        expect(row).toMatchObject({ scanStatus: 'CLEAN', previewStatus: 'READY' });
        return;
      }
      expect(result.problem?.code).toBe(expected.code);
      expect(row.previewStatus).not.toBe('READY');
      expect(await keysUnder('games', prefix)).toEqual([]);
      if (expected.status === 'REJECTED') {
        expect(row.scanStatus).toBe('UNSAFE');
      } else if (['DETECT', 'CONFIGURE', 'STORE', 'FINALIZE'].includes(expected.stage)) {
        expect(row).toMatchObject({ scanStatus: 'CLEAN', previewStatus: 'FAILED' });
      } else {
        expect(row.scanStatus).toBe('FAILED');
      }
    },
  );

  it('marks a ZIP holding the EICAR test file UNSAFE (generated at run time, never committed)', async () => {
    const test = await createFile(
      'GAME_ZIP',
      createZip([...minimalGameFiles(), { path: 'eicar.com', data: eicarTestFile() }]),
    );
    const { api } = recordingApi();
    await scanSubmissionFile(test.fileId, contextOf(api));
    const row = await fileRow(test.fileId);
    expect(row).toMatchObject({ scanStatus: 'UNSAFE', previewStatus: 'NONE' });
    const result = SubmissionFileScanResultSchema.parse(row.scanResult);
    expect(result.problem?.code).toBe('MALWARE_DETECTED');
    expect(result.checks?.malware.status).toBe('INFECTED');
    expect(await keysUnder('games', storageKeys.submissionPrefix(test.submissionId))).toEqual([]);
  });

  it('leaves a file alone while its submission is not being scanned', async () => {
    const test = await createFile('GAME_ZIP', createZip(minimalGameFiles()), {
      status: 'AWAITING_FILES',
    });
    const { api, finished } = recordingApi();
    await scanSubmissionFile(test.fileId, contextOf(api));
    expect(await fileRow(test.fileId)).toMatchObject({ scanStatus: 'PENDING' });
    expect(finished).toEqual([]);
  });

  it('marks the file FAILED when its upload is no longer in quarantine, and still tells the API', async () => {
    const test = await createFile('GAME_ZIP', createZip(minimalGameFiles()));
    await storage.deletePrefix('quarantine', storageKeys.uploadPrefix(test.uploadSessionId));
    const { api, finished } = recordingApi();
    await scanSubmissionFile(test.fileId, contextOf(api));
    const row = await fileRow(test.fileId);
    expect(row.scanStatus).toBe('FAILED');
    expect(finished).toEqual([test.submissionId]);
  });
});

describe('scan-submission-file: icons and screenshots', () => {
  it('decodes a real image, saves its true type and size and keeps a WebP copy in quarantine', async () => {
    const test = await createFile('ICON', await png(512, 256));
    const { api, finished } = recordingApi();
    await scanSubmissionFile(test.fileId, contextOf(api));
    const row = await fileRow(test.fileId);
    expect(row).toMatchObject({
      scanStatus: 'CLEAN',
      mimeType: 'image/png',
      width: 512,
      height: 256,
    });
    expect(row.checksumSha256).toMatch(/^[0-9a-f]{64}$/u);
    const previewKey = storageKeys.submissionImagePreview(test.submissionId, test.fileId);
    const stored = await storage.headObject('quarantine', previewKey);
    expect(stored?.contentType).toBe('image/webp');
    expect(await keysUnder('games', storageKeys.submissionPrefix(test.submissionId))).toEqual([]);
    expect(finished).toEqual([test.submissionId]);
  });

  it('marks a file that does not decode as an image UNSAFE, whatever type it claimed', async () => {
    const test = await createFile('SCREENSHOT', Buffer.from('<?php system($_GET["c"]); ?>'));
    const { api } = recordingApi();
    await scanSubmissionFile(test.fileId, contextOf(api));
    const row = await fileRow(test.fileId);
    expect(row.scanStatus).toBe('UNSAFE');
    expect(SubmissionFileScanResultSchema.parse(row.scanResult).problem?.code).toBe(
      'UNSAFE_FILE_TYPE',
    );
    const previewKey = storageKeys.submissionImagePreview(test.submissionId, test.fileId);
    expect(await storage.headObject('quarantine', previewKey)).toBeNull();
  });

  it('refuses an SVG declared as a PNG', async () => {
    const svg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><script>alert(1)</script></svg>',
    );
    const test = await createFile('ICON', svg);
    const { api } = recordingApi();
    await scanSubmissionFile(test.fileId, contextOf(api));
    expect((await fileRow(test.fileId)).scanStatus).toBe('UNSAFE');
  });

  it('marks the EICAR test file sent as an image UNSAFE', async () => {
    const test = await createFile('SCREENSHOT', eicarTestFile());
    const { api } = recordingApi();
    await scanSubmissionFile(test.fileId, contextOf(api));
    const row = await fileRow(test.fileId);
    expect(row.scanStatus).toBe('UNSAFE');
    expect(SubmissionFileScanResultSchema.parse(row.scanResult).problem?.code).toBe(
      'MALWARE_DETECTED',
    );
  });
});
