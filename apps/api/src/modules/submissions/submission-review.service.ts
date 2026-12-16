/**
 * The review side of submissions (kyp/backend/api-design.md, submissions; decision 0028 sections 1, 5, 6
 * and 9): the queue, the detail, notes, the checked images, downloads, the email preview, the private
 * preview, the decisions and the conversion to a draft game.
 *
 * Rules:
 * - A decision is allowed only from the statuses the transition table lists. It runs in one transaction:
 *   `UPDATE … WHERE status = <the status read>`, a history row with the email it queues, a review row and an
 *   audit entry. Whoever loses a race, or acts on a page that is out of date, gets
 *   `409 SUBMISSION_STATUS_CHANGED`. Each decision emails the developer once, after the commit.
 * - Requesting changes gives the developer `changesRequestedExpiryDays` to upload again; approving changes
 *   nothing else (it never creates or publishes a game); rejecting needs a reason, which the developer sees.
 * - Images are served from their checked WebP copy, never from the upload. Only a clean file can be
 *   downloaded: a five-minute signed URL that downloads it as an attachment, audit logged.
 * - Converting (needs `games.create` too) runs once, for an `APPROVED` submission. One transaction creates
 *   the `DRAFT` game (developer, names, `source_submission_id`, ads switch, `LIFECYCLE`), its first build
 *   from the quarantined ZIP upload and a media asset per checked image, and moves the submission to
 *   `CONVERTED_TO_DRAFT`. After the commit the images are copied into media processing, `process-build`
 *   runs the whole pipeline again, and the submission's preview files are deleted.
 */
import type { Readable } from 'node:stream';

import { renderEmail } from '@zappyo/email-templates';
import { runInTransaction, type DatabaseClient, type Transaction } from '@zappyo/database';
import { StorageError, storageKeys, type Storage } from '@zappyo/storage';
import {
  canMoveSubmission,
  isMediaUploadMimeType,
  MEDIA_ORIGINAL_EXTENSIONS,
  parseSort,
  PROCESS_BUILD,
  PROCESS_IMAGE,
  SUBMISSION_SORT_FIELDS,
  type AddSubmissionNoteBody,
  type AdminSubmission,
  type AdminSubmissionListItem,
  type ApproveSubmissionBody,
  type ConvertedSubmission,
  type EmailPreview,
  type GameMediaRole,
  type ListSubmissionsQuery,
  type PreviewToken,
  type RejectSubmissionBody,
  type RequestSubmissionChangesBody,
  type SubmissionEmailPreviewBody,
  type SubmissionFileDownload,
  type SubmissionsSettings,
  type SubmissionStatus,
} from '@zappyo/validation';
import type { PublicUrls } from '@zappyo/storage';
import type { Logger } from 'pino';

import type { AuditLog } from '../../common/audit/index.js';
import type { AdminSessionContext } from '../../common/auth/admin-session.js';
import {
  BusinessRuleError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../common/errors/index.js';
import { paginate, type Page } from '../../common/http/paginate.js';
import type { RequestContext } from '../../common/http/request-context.js';
import type { JobProducer } from '../../common/queues/job-producer.js';
import type { Clock } from '../../common/time/clock.js';
import type { PreviewTokens } from '../game-builds/index.js';
import type { DraftGames } from '../games/index.js';
import { greetingNameOf, type AfterCommit, type SubmissionFlow } from './submission-flow.js';
import {
  hasImagePreview,
  previewableFileOf,
  scanResultOf,
  toAdminSubmission,
  toAdminSubmissionListItem,
} from './submissions.mapper.js';
import {
  addReview,
  createConvertedBuild,
  createConvertedMediaAsset,
  findFile,
  findSubmission,
  findSubmissionDetail,
  listFiles,
  listSubmissions,
  markConvertedFiles,
  moveStatus,
  type SubmissionFileRow,
  type SubmissionRow,
} from './submissions.repository.js';

export interface SubmissionReviewService {
  list(query: ListSubmissionsQuery): Promise<Page<AdminSubmissionListItem>>;
  get(submissionId: string): Promise<AdminSubmission>;
  addNote(
    actor: AdminSessionContext,
    submissionId: string,
    body: AddSubmissionNoteBody,
  ): Promise<AdminSubmission>;
  image(submissionId: string, fileId: string): Promise<Readable>;
  download(
    actor: AdminSessionContext,
    submissionId: string,
    fileId: string,
    context: RequestContext,
  ): Promise<SubmissionFileDownload>;
  emailPreview(submissionId: string, body: SubmissionEmailPreviewBody): Promise<EmailPreview>;
  createPreview(
    actor: AdminSessionContext,
    submissionId: string,
    context: RequestContext,
  ): Promise<PreviewToken>;
  requestChanges(
    actor: AdminSessionContext,
    submissionId: string,
    body: RequestSubmissionChangesBody,
    context: RequestContext,
  ): Promise<AdminSubmission>;
  approve(
    actor: AdminSessionContext,
    submissionId: string,
    body: ApproveSubmissionBody,
    context: RequestContext,
  ): Promise<AdminSubmission>;
  reject(
    actor: AdminSessionContext,
    submissionId: string,
    body: RejectSubmissionBody,
    context: RequestContext,
  ): Promise<AdminSubmission>;
  convert(
    actor: AdminSessionContext,
    submissionId: string,
    context: RequestContext,
  ): Promise<ConvertedSubmission>;
}

export interface SubmissionReviewServiceDependencies {
  database: DatabaseClient;
  storage: Storage;
  publicUrls: Pick<PublicUrls, 'gamePreview'>;
  jobs: JobProducer;
  audit: AuditLog;
  clock: Clock;
  logger: Logger;
  flow: SubmissionFlow;
  previewTokens: PreviewTokens;
  draftGames: DraftGames;
  readSettings: () => Promise<SubmissionsSettings>;
  webOrigin: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const DOWNLOAD_SECONDS = 5 * 60;
const NOT_FOUND_MESSAGE = 'This submission does not exist.';
const FILE_NOT_FOUND = 'This file does not exist.';
const STATUS_CHANGED = 'This submission changed since you opened it. Reload it and try again.';
const SHORT_DESCRIPTION_LENGTH = 160;

/** A decision and what it writes. */
interface Decision {
  to: SubmissionStatus;
  review: { kind: 'REQUEST_CHANGES' | 'APPROVE' | 'REJECT'; message: string };
  audit: 'submissions.changes_requested' | 'submissions.approved' | 'submissions.rejected';
  summary: string;
  email:
    | { template: 'submission-changes-requested'; message: string }
    | { template: 'submission-approved'; message: string }
    | { template: 'submission-rejected'; reason: string };
}

/** `attachment` with the file's name, plain ASCII and the UTF-8 form, so no browser guesses. */
export function attachmentDisposition(fileName: string): string {
  const ascii = fileName.replace(/[^\x20-\x7e]/gu, '_').replace(/["\\]/gu, '_');
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}

/** The first sentence-sized part of the description, for the draft's short description. */
function shortDescriptionOf(description: string): string {
  const oneLine = description.replace(/\s+/gu, ' ').trim();
  return oneLine.length <= SHORT_DESCRIPTION_LENGTH
    ? oneLine
    : `${oneLine.slice(0, SHORT_DESCRIPTION_LENGTH - 1).trimEnd()}…`;
}

export function createSubmissionReviewService({
  database,
  storage,
  publicUrls,
  jobs,
  audit,
  clock,
  logger,
  flow,
  previewTokens,
  draftGames,
  readSettings,
  webOrigin,
}: SubmissionReviewServiceDependencies): SubmissionReviewService {
  async function load(
    client: DatabaseClient | Transaction,
    submissionId: string,
  ): Promise<SubmissionRow> {
    const submission = await findSubmission(client, submissionId);
    if (submission === null) {
      throw new NotFoundError('NOT_FOUND', NOT_FOUND_MESSAGE);
    }
    return submission;
  }

  async function detail(submissionId: string): Promise<AdminSubmission> {
    const row = await findSubmissionDetail(database, submissionId);
    if (row === null) {
      throw new NotFoundError('NOT_FOUND', NOT_FOUND_MESSAGE);
    }
    return toAdminSubmission(row);
  }

  async function loadFile(submissionId: string, fileId: string): Promise<SubmissionFileRow> {
    const file = await findFile(database, fileId);
    if (file?.submissionId !== submissionId) {
      throw new NotFoundError('NOT_FOUND', FILE_NOT_FOUND);
    }
    return file;
  }

  async function decide(
    actor: AdminSessionContext,
    submissionId: string,
    decision: Decision,
    context: RequestContext,
  ): Promise<AdminSubmission> {
    const settings = await readSettings();
    const after = await runInTransaction(database, async (transaction) => {
      const submission = await load(transaction, submissionId);
      if (!canMoveSubmission(submission.status, decision.to)) {
        throw new ConflictError('SUBMISSION_STATUS_CHANGED', STATUS_CHANGED, {
          status: submission.status,
        });
      }
      const now = clock.now();
      const historyId = await moveStatus(
        transaction,
        {
          submissionId,
          from: submission.status,
          to: decision.to,
          changedByAdminId: actor.adminUserId,
          reason: decision.review.message,
          emailKind: decision.email.template,
          change:
            decision.to === 'CHANGES_REQUESTED'
              ? {
                  expiresAt: new Date(now.getTime() + settings.changesRequestedExpiryDays * DAY_MS),
                  filesFinishedAt: null,
                }
              : {
                  expiresAt: null,
                  ...(decision.to === 'REJECTED'
                    ? { rejectionReason: decision.review.message }
                    : {}),
                },
        },
        now,
      );
      if (historyId === null) {
        throw new ConflictError('SUBMISSION_STATUS_CHANGED', STATUS_CHANGED);
      }
      await addReview(
        transaction,
        {
          submissionId,
          adminUserId: actor.adminUserId,
          kind: decision.review.kind,
          message: decision.review.message,
          isInternal: false,
        },
        now,
      );
      await audit.record(
        {
          adminUserId: actor.adminUserId,
          action: decision.audit,
          entityType: 'game_submission',
          entityId: submissionId,
          summary: `${decision.summary} ${submission.gameTitle}`,
          details: { from: submission.status, to: decision.to },
          context,
        },
        transaction,
      );
      return flow.developerEmail(
        transaction,
        submission,
        decision.email,
        `${decision.email.template}:${historyId}`,
        context.requestId,
      );
    });
    await flow.runAfterCommit([after]);
    return detail(submissionId);
  }

  /** Copies the converted images into media processing and queues the jobs. Failures are logged. */
  async function afterConversion(
    submissionId: string,
    buildId: string | null,
    media: ReadonlyArray<{
      file: SubmissionFileRow;
      mediaAssetId: string;
      createdAt: Date;
      extension: string;
    }>,
    requestId: string,
  ): Promise<void> {
    for (const item of media) {
      try {
        await storage.copyObject(
          { bucket: 'quarantine', key: item.file.storageKey },
          {
            bucket: 'media',
            key: storageKeys.mediaVariant(
              item.mediaAssetId,
              item.createdAt,
              'original',
              item.extension,
            ),
          },
        );
        await jobs.enqueue(PROCESS_IMAGE, { mediaAssetId: item.mediaAssetId }, { requestId });
      } catch (error) {
        // The asset stays PROCESSING; the media worker marks an asset without its original FAILED.
        logger.error(
          { err: error, mediaAssetId: item.mediaAssetId },
          'a converted image was not queued',
        );
      }
    }
    if (buildId !== null) {
      try {
        await jobs.enqueue(PROCESS_BUILD, { buildId }, { requestId });
      } catch (error) {
        // The build is QUEUED; the stuck-build sweep queues it again.
        logger.error({ err: error, buildId }, 'process-build could not be queued');
      }
    }
    try {
      // The preview build and image previews are no longer needed; the ZIP upload stays for process-build,
      // which deletes it when it is done.
      const prefix = storageKeys.submissionPrefix(submissionId);
      await storage.deletePrefix('games', prefix);
      await storage.deletePrefix('quarantine', prefix);
      for (const item of media) {
        if (item.file.uploadSessionId !== null) {
          await storage.deletePrefix(
            'quarantine',
            storageKeys.uploadPrefix(item.file.uploadSessionId),
          );
        }
      }
      await markConvertedFiles(database, submissionId, clock.now());
    } catch (error) {
      logger.error(
        { err: error, submissionId },
        'the preview files of a converted submission were not deleted',
      );
    }
  }

  return {
    async list(query) {
      const sort = parseSort(query.sort, SUBMISSION_SORT_FIELDS);
      return paginate(query, async (window) => {
        const { items, total } = await listSubmissions(
          database,
          {
            status: query.status,
            gameType: query.gameType,
            developerId: query.developerId,
            q: query.q,
            from: query.from === undefined ? undefined : new Date(`${query.from}T00:00:00.000Z`),
            before:
              query.to === undefined
                ? undefined
                : new Date(new Date(`${query.to}T00:00:00.000Z`).getTime() + DAY_MS),
            sort,
          },
          window,
        );
        return { items: items.map(toAdminSubmissionListItem), total };
      });
    },

    get: detail,

    async addNote(actor, submissionId, { message }) {
      await runInTransaction(database, async (transaction) => {
        await load(transaction, submissionId);
        await addReview(
          transaction,
          { submissionId, adminUserId: actor.adminUserId, kind: 'NOTE', message, isInternal: true },
          clock.now(),
        );
      });
      return detail(submissionId);
    },

    async image(submissionId, fileId) {
      const file = await loadFile(submissionId, fileId);
      if (!hasImagePreview(file)) {
        throw new NotFoundError('NOT_FOUND', 'This file has no checked image to show.');
      }
      try {
        return await storage.getObjectStream(
          'quarantine',
          storageKeys.submissionImagePreview(submissionId, fileId),
        );
      } catch (error) {
        if (error instanceof StorageError && error.code === 'NOT_FOUND') {
          throw new NotFoundError('NOT_FOUND', 'This file has no checked image to show.');
        }
        throw error;
      }
    },

    async download(actor, submissionId, fileId, context) {
      const file = await loadFile(submissionId, fileId);
      if (file.scanStatus !== 'CLEAN' || file.filesDeletedAt !== null) {
        throw new BusinessRuleError(
          'BUSINESS_RULE_FAILED',
          file.filesDeletedAt === null
            ? 'Only a file that passed its checks can be downloaded.'
            : 'This file was deleted.',
          { scanStatus: file.scanStatus },
        );
      }
      const url = await storage.signGetObject('quarantine', file.storageKey, DOWNLOAD_SECONDS, {
        contentDisposition: attachmentDisposition(file.fileName),
      });
      await audit.record({
        adminUserId: actor.adminUserId,
        action: 'submissions.file_downloaded',
        entityType: 'game_submission',
        entityId: submissionId,
        summary: `Downloaded ${file.fileName}`,
        details: { fileId, role: file.role, sizeBytes: Number(file.sizeBytes) },
        context,
      });
      return {
        url,
        expiresAt: new Date(clock.now().getTime() + DOWNLOAD_SECONDS * 1000).toISOString(),
      };
    },

    async emailPreview(submissionId, body) {
      const submission = await load(database, submissionId);
      // The real email carries a status link with a token; the preview shows the page without one.
      const base = {
        contactName: greetingNameOf(submission),
        gameTitle: submission.gameTitle,
        statusUrl: new URL('/submit-game/status', webOrigin).toString(),
      };
      switch (body.decision) {
        case 'REQUEST_CHANGES':
          return renderEmail({
            template: 'submission-changes-requested',
            variables: { ...base, message: body.message },
          });
        case 'APPROVE':
          return renderEmail({
            template: 'submission-approved',
            variables: { ...base, message: body.message },
          });
        case 'REJECT':
          return renderEmail({
            template: 'submission-rejected',
            variables: { ...base, reason: body.reason },
          });
      }
    },

    async createPreview(actor, submissionId, context) {
      const submission = await load(database, submissionId);
      const file = previewableFileOf(submission, await listFiles(database, submissionId));
      if (file === null || submission.previewKey === null) {
        throw new ConflictError(
          'INVALID_STATE_TRANSITION',
          'This submission has no game that can be previewed.',
          { status: submission.status },
        );
      }
      const issued = previewTokens.issue({
        kind: 'submission',
        previewKey: submission.previewKey,
        buildId: file.previewBuildId,
        adminUserId: actor.adminUserId,
      });
      await audit.record({
        adminUserId: actor.adminUserId,
        action: 'submissions.preview_issued',
        entityType: 'game_submission',
        entityId: submissionId,
        summary: `Opened a private preview of ${submission.gameTitle}`,
        details: { fileId: file.id, previewBuildId: file.previewBuildId },
        context,
      });
      return {
        url: publicUrls.gamePreview(
          submission.previewKey,
          file.previewBuildId,
          file.previewEntryPoint,
          issued.token,
        ),
        expiresAt: new Date(issued.expiresAt * 1000).toISOString(),
      };
    },

    async requestChanges(actor, submissionId, { message }, context) {
      return decide(
        actor,
        submissionId,
        {
          to: 'CHANGES_REQUESTED',
          review: { kind: 'REQUEST_CHANGES', message },
          audit: 'submissions.changes_requested',
          summary: 'Asked for changes to',
          email: { template: 'submission-changes-requested', message },
        },
        context,
      );
    },

    async approve(actor, submissionId, { message }, context) {
      return decide(
        actor,
        submissionId,
        {
          to: 'APPROVED',
          review: { kind: 'APPROVE', message },
          audit: 'submissions.approved',
          summary: 'Approved',
          email: { template: 'submission-approved', message },
        },
        context,
      );
    },

    async reject(actor, submissionId, { reason }, context) {
      return decide(
        actor,
        submissionId,
        {
          to: 'REJECTED',
          review: { kind: 'REJECT', message: reason },
          audit: 'submissions.rejected',
          summary: 'Rejected',
          email: { template: 'submission-rejected', reason },
        },
        context,
      );
    },

    async convert(actor, submissionId, context) {
      if (!actor.permissions.includes('games.create')) {
        throw new ForbiddenError('FORBIDDEN', 'You do not have permission to do this.');
      }
      const outcome = await runInTransaction(database, async (transaction) => {
        const submission = await load(transaction, submissionId);
        if (!canMoveSubmission(submission.status, 'CONVERTED_TO_DRAFT')) {
          throw new ConflictError('SUBMISSION_STATUS_CHANGED', STATUS_CHANGED, {
            status: submission.status,
          });
        }
        const files = (await listFiles(transaction, submissionId)).filter(
          (file) => file.scanStatus === 'CLEAN' && file.filesDeletedAt === null,
        );
        const zip = files.find((file) => file.role === 'GAME_ZIP' && file.uploadSessionId !== null);
        const isExternal = submission.gameType === 'EXTERNAL_IFRAME';
        if (!isExternal && zip === undefined) {
          throw new BusinessRuleError(
            'BUSINESS_RULE_FAILED',
            'This submission has no checked game ZIP to build the game from.',
          );
        }
        const media: Array<{
          file: SubmissionFileRow;
          mediaAssetId: string;
          createdAt: Date;
          extension: string;
          role: GameMediaRole;
        }> = [];
        for (const file of files) {
          const { mimeType, checksumSha256 } = file;
          if (
            file.role === 'GAME_ZIP' ||
            mimeType === null ||
            checksumSha256 === null ||
            !isMediaUploadMimeType(mimeType)
          ) {
            continue;
          }
          const asset = await createConvertedMediaAsset(
            transaction,
            {
              originalFileName: file.fileName,
              mimeType,
              sizeBytes: file.sizeBytes,
              checksumSha256,
              uploadedByAdminId: actor.adminUserId,
            },
            (mediaAssetId, createdAt) => storageKeys.mediaPrefix(mediaAssetId, createdAt),
          );
          media.push({
            file,
            mediaAssetId: asset.id,
            createdAt: asset.createdAt,
            extension: MEDIA_ORIGINAL_EXTENSIONS[mimeType],
            role: file.role === 'ICON' ? 'ICON' : 'SCREENSHOT',
          });
        }
        const zipConfig =
          zip === undefined ? null : (scanResultOf(zip)?.previewRuntimeConfig ?? null);
        const game = await draftGames.createFromSubmission(
          transaction,
          {
            title: submission.gameTitle,
            integrationMethod: isExternal ? 'EXTERNAL_URL' : 'ZIP_UPLOAD',
            gameType: isExternal ? 'EXTERNAL_IFRAME' : (zip?.previewEngine ?? submission.gameType),
            externalUrl: isExternal ? submission.externalUrl : null,
            shortDescription: shortDescriptionOf(submission.description),
            developerId: submission.developerId,
            developerName: submission.developer.name,
            developerWebsite: submission.developer.website,
            licenseInfo: submission.licenseInfo,
            supportedDevices: submission.supportedDevices,
            // Ads stay off for a game that declares ads or SDKs of its own (decision 0028 section 5).
            isAdsEnabled: submission.thirdPartySdkDetails.trim() === '',
            sourceSubmissionId: submissionId,
            runtimeConfig: zipConfig,
            media: media.map((item) => ({
              role: item.role,
              mediaAssetId: item.mediaAssetId,
              sortOrder: item.role === 'ICON' ? 0 : item.file.sortOrder,
            })),
          },
          actor,
          context,
        );
        const build =
          zip?.uploadSessionId === undefined || zip.uploadSessionId === null
            ? null
            : await createConvertedBuild(
                transaction,
                {
                  gameId: game.id,
                  uploadSessionId: zip.uploadSessionId,
                  checksumSha256: zip.checksumSha256,
                  uploadedByAdminId: actor.adminUserId,
                },
                (buildId) => storageKeys.buildPrefix(game.gameKey, buildId),
              );
        const historyId = await moveStatus(
          transaction,
          {
            submissionId,
            from: submission.status,
            to: 'CONVERTED_TO_DRAFT',
            changedByAdminId: actor.adminUserId,
            reason: '',
            emailKind: null,
            change: { convertedGameId: game.id, expiresAt: null },
          },
          clock.now(),
        );
        if (historyId === null) {
          throw new ConflictError('SUBMISSION_STATUS_CHANGED', STATUS_CHANGED);
        }
        await audit.record(
          {
            adminUserId: actor.adminUserId,
            action: 'submissions.converted',
            entityType: 'game_submission',
            entityId: submissionId,
            summary: `Made a draft game from ${submission.gameTitle}`,
            details: { gameId: game.id, buildId: build?.id ?? null, mediaCount: media.length },
            context,
          },
          transaction,
        );
        return { gameId: game.id, buildId: build?.id ?? null, media };
      });
      const after: AfterCommit = async () =>
        afterConversion(submissionId, outcome.buildId, outcome.media, context.requestId);
      await flow.runAfterCommit([after]);
      return {
        submissionId,
        status: 'CONVERTED_TO_DRAFT',
        gameId: outcome.gameId,
        buildId: outcome.buildId,
      };
    },
  };
}
