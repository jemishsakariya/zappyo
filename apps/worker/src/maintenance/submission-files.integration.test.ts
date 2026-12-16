/**
 * P6-BE-04 and P6-BE-16: `expire-submissions` and `purge-submission-files` against a real database and the
 * local Garage, and the `requeue-stuck-submission-scans` sweep's call to the API. Each test makes its own
 * submissions; the jobs only touch rows whose dates make them due, so they are given a clock far ahead.
 */
import { randomBytes, randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';

import { storageKeys } from '@zappyo/storage';
import type { SubmissionStatus } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import type { JobContext } from '#src/common/define-job.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import {
  captureEmails,
  captureLogger,
  unusedClamav,
  unusedInternalApi,
  useTestStorage,
} from '#test/helpers/test-worker.js';

import { expireSubmissions } from './expire-submissions.job.js';
import { purgeSubmissionFiles } from './purge-submission-files.job.js';
import { requeueStuckSubmissionScansJob } from './requeue-stuck-submission-scans.job.js';

const database = useTestDatabase();
const storage = useTestStorage();
const DAY_MS = 24 * 60 * 60 * 1000;

function contextAt(time: Date, internalApi = unusedInternalApi()): JobContext {
  return {
    jobId: '1',
    attempt: 1,
    requestId: null,
    signal: new AbortController().signal,
    logger: captureLogger().logger,
    database: database.client,
    email: captureEmails().transport,
    storage,
    clamav: unusedClamav(),
    tempDir: tmpdir(),
    internalApi,
    website: null,
    now: () => time,
  };
}

interface TestSubmission {
  id: string;
  uploadSessionId: string;
  fileId: string;
}

/** A submission with one finished upload, a preview build and an image copy in storage. */
async function createSubmission(
  status: SubmissionStatus,
  expiresAt: Date | null,
): Promise<TestSubmission> {
  const developer = await database.client.developer.create({
    data: { name: 'Owl Games', email: `owl-${randomBytes(6).toString('hex')}@example.com` },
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
      status,
      expiresAt,
    },
  });
  const sessionId = randomUUID();
  const storageKey = storageKeys.uploadArchive(sessionId);
  await database.client.uploadSession.create({
    data: {
      id: sessionId,
      purpose: 'SUBMISSION_FILE',
      kind: 'ZIP',
      status: 'COMPLETED',
      storageKey,
      fileName: 'game.zip',
      declaredSizeBytes: 3n,
      submissionId: submission.id,
      submissionFileRole: 'GAME_ZIP',
      expiresAt: new Date(Date.now() + 3_600_000),
      completedAt: new Date(),
    },
  });
  const previewBuildId = randomUUID();
  const file = await database.client.submissionFile.create({
    data: {
      submissionId: submission.id,
      role: 'GAME_ZIP',
      uploadSessionId: sessionId,
      storageKey,
      fileName: 'game.zip',
      sizeBytes: 3n,
      scanStatus: 'CLEAN',
      previewStatus: 'READY',
      previewBuildId,
    },
  });
  await storage.putObject('quarantine', storageKey, Buffer.from('zip'), {
    contentType: 'application/zip',
  });
  await storage.putObject(
    'games',
    storageKeys.submissionBuildFile(submission.id, previewBuildId, 'index.html'),
    Buffer.from('<p>owl</p>'),
    { contentType: 'text/html; charset=utf-8' },
  );
  await storage.putObject(
    'quarantine',
    storageKeys.submissionImagePreview(submission.id, randomUUID()),
    Buffer.from('webp'),
    { contentType: 'image/webp' },
  );
  return { id: submission.id, uploadSessionId: sessionId, fileId: file.id };
}

async function storedKeys(submission: TestSubmission): Promise<string[]> {
  const keys: string[] = [];
  for (const [bucket, prefix] of [
    ['quarantine', storageKeys.uploadPrefix(submission.uploadSessionId)],
    ['quarantine', storageKeys.submissionPrefix(submission.id)],
    ['games', storageKeys.submissionPrefix(submission.id)],
  ] as const) {
    for await (const object of storage.listObjects(bucket, prefix)) {
      keys.push(object.key);
    }
  }
  return keys;
}

async function statusOf(id: string): Promise<SubmissionStatus> {
  return (await database.client.gameSubmission.findUniqueOrThrow({ where: { id } })).status;
}

describe('expire-submissions', () => {
  it('expires stale submissions at both stages, writes history and deletes their files at once', async () => {
    const now = new Date();
    const past = new Date(now.getTime() - 60_000);
    const unverified = await createSubmission('PENDING_EMAIL_VERIFICATION', past);
    const awaiting = await createSubmission('AWAITING_FILES', past);
    const changes = await createSubmission('CHANGES_REQUESTED', past);

    const expired = await expireSubmissions(contextAt(now));
    expect(expired).toEqual(expect.arrayContaining([unverified.id, awaiting.id, changes.id]));

    for (const submission of [unverified, awaiting, changes]) {
      expect(await statusOf(submission.id)).toBe('EXPIRED');
      expect(await storedKeys(submission)).toEqual([]);
      const file = await database.client.submissionFile.findUniqueOrThrow({
        where: { id: submission.fileId },
      });
      // The record stays; only the stored files are gone.
      expect(file.filesDeletedAt).not.toBeNull();
      const history = await database.client.submissionStatusHistory.findMany({
        where: { submissionId: submission.id, toStatus: 'EXPIRED' },
      });
      expect(history).toHaveLength(1);
      expect(history[0]?.changedByAdminId).toBeNull();
      expect(history[0]?.emailKind).toBeNull();
    }
    const changesHistory = await database.client.submissionStatusHistory.findFirstOrThrow({
      where: { submissionId: changes.id, toStatus: 'EXPIRED' },
    });
    expect(changesHistory.fromStatus).toBe('CHANGES_REQUESTED');
  });

  it('leaves submissions that are not due, or not waiting on the developer, alone', async () => {
    const now = new Date();
    const fresh = await createSubmission(
      'PENDING_EMAIL_VERIFICATION',
      new Date(now.getTime() + DAY_MS),
    );
    const scanning = await createSubmission('SCANNING', new Date(now.getTime() - DAY_MS));
    const review = await createSubmission('PENDING_REVIEW', null);

    const expired = await expireSubmissions(contextAt(now));
    for (const submission of [fresh, scanning, review]) {
      expect(expired).not.toContain(submission.id);
      expect(await storedKeys(submission)).toHaveLength(3);
    }
    expect(await statusOf(fresh.id)).toBe('PENDING_EMAIL_VERIFICATION');
    expect(await statusOf(scanning.id)).toBe('SCANNING');
  });

  it('does nothing more the second time', async () => {
    const now = new Date();
    const stale = await createSubmission('AWAITING_FILES', new Date(now.getTime() - 1_000));
    await expireSubmissions(contextAt(now));
    expect(await expireSubmissions(contextAt(now))).not.toContain(stale.id);
    expect(
      await database.client.submissionStatusHistory.count({
        where: { submissionId: stale.id, toStatus: 'EXPIRED' },
      }),
    ).toBe(1);
  });
});

describe('purge-submission-files', () => {
  async function reject(submission: TestSubmission, at: Date): Promise<void> {
    await database.client.submissionStatusHistory.create({
      data: {
        submissionId: submission.id,
        fromStatus: 'PENDING_REVIEW',
        toStatus: 'REJECTED',
        reason: 'Not ours to publish.',
        createdAt: at,
      },
    });
  }

  it('deletes only the files past retention and keeps the record', async () => {
    const now = new Date();
    // The default retention is 90 days.
    const old = await createSubmission('REJECTED', null);
    await reject(old, new Date(now.getTime() - 91 * DAY_MS));
    const recent = await createSubmission('REJECTED', null);
    await reject(recent, new Date(now.getTime() - 10 * DAY_MS));

    const purged = await purgeSubmissionFiles(contextAt(now));
    expect(purged).toContain(old.id);
    expect(purged).not.toContain(recent.id);
    expect(await storedKeys(old)).toEqual([]);
    expect(await storedKeys(recent)).toHaveLength(3);
    const kept = await database.client.gameSubmission.findUniqueOrThrow({
      where: { id: old.id },
      include: { files: true, statusHistory: true },
    });
    expect(kept.status).toBe('REJECTED');
    expect(kept.files).toHaveLength(1);
    expect(kept.files[0]?.filesDeletedAt).not.toBeNull();
    expect(kept.statusHistory).toHaveLength(1);
    // Running again finds nothing left to do for it.
    expect(await purgeSubmissionFiles(contextAt(now))).not.toContain(old.id);
  });

  it('cleans up what an expiry left behind', async () => {
    const leftover = await createSubmission('EXPIRED', null);
    expect(await purgeSubmissionFiles(contextAt(new Date()))).toContain(leftover.id);
    expect(await storedKeys(leftover)).toEqual([]);
  });

  it('never touches a converted submission or its game’s build', async () => {
    const converted = await createSubmission('CONVERTED_TO_DRAFT', null);
    await reject(converted, new Date(Date.now() - 400 * DAY_MS));
    const gameKey = `g${randomBytes(6).toString('hex')}`;
    const game = await database.client.game.create({
      data: {
        gameKey,
        slug: `game-${gameKey}`,
        title: 'Owl Run',
        integrationMethod: 'ZIP_UPLOAD',
        sourceSubmissionId: converted.id,
      },
    });
    const build = await database.client.gameBuild.create({
      data: {
        gameId: game.id,
        versionNumber: 1,
        status: 'QUEUED',
        uploadSessionId: converted.uploadSessionId,
        storagePrefix: '',
      },
    });
    const buildKey = storageKeys.buildFile(gameKey, build.id, 'index.html');
    await storage.putObject('games', buildKey, Buffer.from('<p>owl</p>'), {
      contentType: 'text/html; charset=utf-8',
    });

    expect(await purgeSubmissionFiles(contextAt(new Date()))).not.toContain(converted.id);
    expect(await storage.headObject('games', buildKey)).not.toBeNull();
    expect(
      await storage.headObject('quarantine', storageKeys.uploadArchive(converted.uploadSessionId)),
    ).not.toBeNull();
  });
});

describe('requeue-stuck-submission-scans', () => {
  it('asks the API to queue lost scans again', async () => {
    let calls = 0;
    const internalApi = {
      ...unusedInternalApi(),
      requeueStuckSubmissionScans: async () => {
        calls += 1;
        return Promise.resolve({ requeuedFiles: [], finishedSubmissions: [] });
      },
    };
    const context = contextAt(new Date(), internalApi);
    await requeueStuckSubmissionScansJob.run(
      {
        id: '1',
        name: 'requeue-stuck-submission-scans',
        data: { payload: {}, requestId: null },
        attemptsMade: 0,
      },
      context,
      new AbortController().signal,
    );
    expect(calls).toBe(1);
  });
});
