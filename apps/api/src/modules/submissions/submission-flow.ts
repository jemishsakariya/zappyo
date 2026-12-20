/**
 * The moves every part of the submissions module shares (decision 0028 sections 1, 5 and 6): entering
 * `SCANNING`, finishing a scan, and deleting a submission's files.
 *
 * Rules:
 * - Entering `SCANNING` (verify, files finished, or new files after a change request) gives the submission
 *   its preview key if it has none, clears `expires_at`, and after the commit emails the developer
 *   (`submission-received`) and queues one `scan-submission-file` job per unscanned file. With no file left
 *   to scan (an external game, or a change request answered without new files) the scan finishes at once.
 * - A scan finishes when every file is scanned: any `UNSAFE` file rejects the submission with a reason
 *   written by the system and emails staff (`staff-submission-auto-rejected`); otherwise it waits for review
 *   and staff get `staff-new-submission`. Finishing again changes nothing.
 * - Emails and jobs go after the commit and never fail the change (`EmailNotifier`); a scan job that could
 *   not be queued is queued again by the `requeue-stuck-submission-scans` sweep.
 */
import { runInTransaction, type DatabaseClient, type Transaction } from '@zappyo/database';
import { storageKeys, type Storage } from '@zappyo/storage';
import {
  SCAN_SUBMISSION_FILE,
  SubmissionFileScanResultSchema,
  type SubmissionStatus,
} from '@zappyo/validation';
import type { Logger } from 'pino';

import type { EmailNotifier } from '../../common/email/index.js';
import type { JobProducer } from '../../common/queues/job-producer.js';
import type { Clock } from '../../common/time/clock.js';
import { DEFAULT_GAME_KEY_PREFIX, generateGameKey } from '../games/index.js';
import {
  issueSubmissionToken,
  submissionReviewUrl,
  submissionStatusUrl,
} from './submission-tokens.js';
import {
  findPendingFileIds,
  findUploadSessionIds,
  isPreviewKeyTaken,
  listFiles,
  lockSubmission,
  markFilesDeleted,
  moveStatus,
  type SubmissionRow,
} from './submissions.repository.js';

/** Work to do once the transaction has committed. */
export type AfterCommit = () => Promise<void>;

const PREVIEW_KEY_ATTEMPTS = 10;
const MAX_REASON = 2_000;

export interface SubmissionFlowDependencies {
  database: DatabaseClient;
  storage: Storage;
  jobs: JobProducer;
  notifier: Pick<EmailNotifier, 'sendAfterCommit' | 'notifyStaff'>;
  clock: Clock;
  logger: Logger;
  webOrigin: string;
  adminOrigin: string;
  /** The first letter of new preview keys (`GAME_KEY_PREFIX`; `g` when left out, decision 0039). */
  gameKeyPrefix?: string;
}

export interface SubmissionFlow {
  /**
   * Moves the submission from `from` to `SCANNING` in the caller's transaction. `null` when it no longer
   * had `from`; otherwise the work to run after the commit.
   */
  enterScanning(
    transaction: Transaction,
    submission: SubmissionRow,
    from: SubmissionStatus,
    requestId: string | null,
  ): Promise<AfterCommit | null>;
  /** Moves a `SCANNING` submission on when every file is scanned; returns where it now stands. */
  finishScan(submissionId: string, requestId: string | null): Promise<SubmissionStatus | null>;
  /**
   * Queues a developer email with a fresh status link, in the caller's transaction (the token is stored
   * there); returns the work that sends it after the commit.
   */
  developerEmail(
    transaction: Transaction,
    submission: SubmissionRow,
    email: DeveloperEmail,
    dedupeKey: string,
    requestId: string | null,
  ): Promise<AfterCommit>;
  /** Deletes every stored file of the submission: uploads, preview builds and image previews. */
  deleteStoredFiles(submissionId: string): Promise<void>;
  /** Runs after-commit work in order; each one logs its own failure. */
  runAfterCommit(actions: readonly AfterCommit[]): Promise<void>;
}

/** A developer email without the status link and the names the flow fills in. */
export type DeveloperEmail =
  | { template: 'submission-received' }
  | { template: 'submission-changes-requested'; message: string }
  | { template: 'submission-approved'; message: string }
  | { template: 'submission-rejected'; reason: string };

/** The name the emails greet: the contact name, or the studio's name when the form left it empty. */
export function greetingNameOf(submission: SubmissionRow): string {
  const { contactName, name } = submission.developer;
  return contactName.trim() === '' ? name : contactName;
}

export function createSubmissionFlow({
  database,
  storage,
  jobs,
  notifier,
  clock,
  logger,
  webOrigin,
  adminOrigin,
  gameKeyPrefix = DEFAULT_GAME_KEY_PREFIX,
}: SubmissionFlowDependencies): SubmissionFlow {
  async function newPreviewKey(transaction: Transaction): Promise<string> {
    for (let attempt = 0; attempt < PREVIEW_KEY_ATTEMPTS; attempt += 1) {
      const key = generateGameKey(gameKeyPrefix);
      if (!(await isPreviewKeyTaken(transaction, key))) {
        return key;
      }
    }
    throw new Error('No free preview key was found.');
  }

  async function queueScans(submissionId: string, requestId: string | null): Promise<void> {
    const fileIds = await findPendingFileIds(database, submissionId);
    if (fileIds.length === 0) {
      await finishScan(submissionId, requestId);
      return;
    }
    for (const fileId of fileIds) {
      try {
        await jobs.enqueue(SCAN_SUBMISSION_FILE, { fileId }, { requestId });
      } catch (error) {
        // The sweep (`requeue-stuck-submission-scans`) queues it again.
        logger.error({ err: error, fileId }, 'scan-submission-file could not be queued');
      }
    }
  }

  async function developerEmail(
    transaction: Transaction,
    submission: SubmissionRow,
    email: DeveloperEmail,
    dedupeKey: string,
    requestId: string | null,
  ): Promise<AfterCommit> {
    const status = await issueSubmissionToken(transaction, submission.id, 'STATUS', clock.now());
    const base = {
      contactName: greetingNameOf(submission),
      gameTitle: submission.gameTitle,
      statusUrl: submissionStatusUrl(webOrigin, status.token),
    };
    const to = submission.developer.email;
    return async () => {
      switch (email.template) {
        case 'submission-received':
          await notifier.sendAfterCommit(
            { template: email.template, variables: base, to, dedupeKey },
            { requestId },
          );
          return;
        case 'submission-changes-requested':
        case 'submission-approved':
          await notifier.sendAfterCommit(
            {
              template: email.template,
              variables: { ...base, message: email.message },
              to,
              dedupeKey,
            },
            { requestId },
          );
          return;
        case 'submission-rejected':
          await notifier.sendAfterCommit(
            {
              template: email.template,
              variables: { ...base, reason: email.reason },
              to,
              dedupeKey,
            },
            { requestId },
          );
          return;
      }
    };
  }

  async function finishScan(
    submissionId: string,
    requestId: string | null,
  ): Promise<SubmissionStatus | null> {
    const outcome = await runInTransaction(database, async (transaction) => {
      const submission = await lockSubmission(transaction, submissionId);
      if (submission === null) {
        return null;
      }
      if (submission.status !== 'SCANNING') {
        return { status: submission.status, notify: null };
      }
      const files = await listFiles(transaction, submissionId);
      if (files.some((file) => file.scanStatus === 'PENDING' || file.scanStatus === 'SCANNING')) {
        return { status: submission.status, notify: null };
      }
      const unsafe = files.find((file) => file.scanStatus === 'UNSAFE');
      const now = clock.now();
      if (unsafe !== undefined) {
        const problem = SubmissionFileScanResultSchema.safeParse(unsafe.scanResult).data?.problem;
        const reason = `The automatic check of ${unsafe.fileName} failed: ${
          problem?.message ?? 'the file is not safe.'
        }`.slice(0, MAX_REASON);
        const historyId = await moveStatus(
          transaction,
          {
            submissionId,
            from: 'SCANNING',
            to: 'REJECTED',
            changedByAdminId: null,
            reason,
            emailKind: null,
            change: { rejectionReason: reason, expiresAt: null },
          },
          now,
        );
        return historyId === null
          ? null
          : {
              status: 'REJECTED' as const,
              notify: { kind: 'auto-rejected' as const, reason, historyId, submission },
            };
      }
      const historyId = await moveStatus(
        transaction,
        {
          submissionId,
          from: 'SCANNING',
          to: 'PENDING_REVIEW',
          changedByAdminId: null,
          reason: '',
          emailKind: null,
        },
        now,
      );
      return historyId === null
        ? null
        : {
            status: 'PENDING_REVIEW' as const,
            notify: { kind: 'ready' as const, reason: '', historyId, submission },
          };
    });
    if (outcome === null) {
      return (
        (
          await database.gameSubmission.findUnique({
            where: { id: submissionId },
            select: { status: true },
          })
        )?.status ?? null
      );
    }
    const { notify } = outcome;
    if (notify !== null) {
      const { submission } = notify;
      const reviewUrl = submissionReviewUrl(adminOrigin, submission.id);
      if (notify.kind === 'ready') {
        await notifier.notifyStaff(
          {
            template: 'staff-new-submission',
            dedupeKey: `submission-ready:${notify.historyId}`,
            variables: {
              gameTitle: submission.gameTitle,
              developerName: submission.developer.name,
              gameType: submission.gameType,
              reviewUrl,
            },
          },
          { requestId },
        );
      } else {
        await notifier.notifyStaff(
          {
            template: 'staff-submission-auto-rejected',
            dedupeKey: `submission-auto-rejected:${notify.historyId}`,
            variables: {
              gameTitle: submission.gameTitle,
              developerName: submission.developer.name,
              reason: notify.reason,
              reviewUrl,
            },
          },
          { requestId },
        );
      }
    }
    return outcome.status;
  }

  return {
    async enterScanning(transaction, submission, from, requestId) {
      const previewKey = submission.previewKey ?? (await newPreviewKey(transaction));
      const historyId = await moveStatus(
        transaction,
        {
          submissionId: submission.id,
          from,
          to: 'SCANNING',
          changedByAdminId: null,
          reason: '',
          emailKind: 'submission-received',
          change: { previewKey, expiresAt: null },
        },
        clock.now(),
      );
      if (historyId === null) {
        return null;
      }
      const sendReceived = await developerEmail(
        transaction,
        submission,
        { template: 'submission-received' },
        `submission-received:${historyId}`,
        requestId,
      );
      return async () => {
        await sendReceived();
        await queueScans(submission.id, requestId);
      };
    },

    finishScan,
    developerEmail,

    async deleteStoredFiles(submissionId) {
      for (const uploadSessionId of await findUploadSessionIds(database, submissionId)) {
        await storage.deletePrefix('quarantine', storageKeys.uploadPrefix(uploadSessionId));
      }
      const prefix = storageKeys.submissionPrefix(submissionId);
      await storage.deletePrefix('quarantine', prefix);
      await storage.deletePrefix('games', prefix);
      await runInTransaction(database, async (transaction) =>
        markFilesDeleted(transaction, submissionId, clock.now()),
      );
    },

    async runAfterCommit(actions) {
      for (const action of actions) {
        try {
          await action();
        } catch (error) {
          logger.error({ err: error }, 'work after a submission change failed');
        }
      }
    },
  };
}
