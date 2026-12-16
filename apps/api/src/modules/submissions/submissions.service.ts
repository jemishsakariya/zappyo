/**
 * The developer's side of a submission (kyp/backend/api-design.md, submissions; decision 0028): the form's
 * settings, creating a submission, confirming the email, "files finished", and the status page.
 *
 * Rules:
 * - Submissions are open when the `submissions.isOpen` setting is on **and** the `developer-terms` page is
 *   published; otherwise `403 SUBMISSIONS_CLOSED` with the reason. The terms version is that page's newest
 *   revision (`developer-terms@r<n>`); another version than the form showed is `409 TERMS_CHANGED` with
 *   `details.currentVersion`.
 * - A game type outside `allowedGameTypes` is `422 GAME_TYPE_NOT_ALLOWED`. One email may send at most
 *   `maxPerEmailPerDay` submissions in 24 hours, counted in Postgres (`429 SUBMISSION_LIMIT_REACHED` with
 *   `Retry-After`), beside the per-address `submission-create` bucket of the route.
 * - Create finds or creates the developer by email (a stranger cannot change an existing developer's
 *   details), links a likely duplicate (same developer, same title) without blocking it, and starts in
 *   `PENDING_EMAIL_VERIFICATION` with `expires_at` after `unverifiedExpiryHours`. It answers an `UPLOAD`
 *   token and emails an `EMAIL_VERIFY` link (with a status link) after the commit.
 * - Verify (single use) marks the developer and the submission verified, then moves to `SCANNING` when the
 *   files are finished and still complete, otherwise to `AWAITING_FILES`. An unknown, used or expired link
 *   is `400 INVALID_TOKEN`.
 * - Resend makes a new verify link for a submission still waiting for its email, from an old verify link
 *   (used or expired) or from the upload token. It answers `202` whatever the state, so it tells nothing.
 * - "Files finished" needs a game ZIP (not for `EXTERNAL_IFRAME`) and an icon
 *   (`422 SUBMISSION_FILES_MISSING` with `details.missing`), records `files_finished_at`, and moves an
 *   `AWAITING_FILES` or `CHANGES_REQUESTED` submission to `SCANNING`.
 * - The status page answers to a valid `STATUS` token only (`404` otherwise) and never shows internal notes
 *   or scan details. A new upload token is given only while `CHANGES_REQUESTED`.
 */
import {
  isUniqueConstraintError,
  runInTransaction,
  type DatabaseClient,
  type Transaction,
} from '@zappyo/database';
import {
  DEVELOPER_TERMS_PAGE_SLUG,
  SUBMISSION_IMAGE_MIME_TYPES,
  type CreatedSubmission,
  type CreateSubmissionBody,
  type PublicSubmissionStatus,
  type ResendSubmissionVerificationBody,
  type SubmissionFileRole,
  type SubmissionsConfig,
  type SubmissionsSettings,
  type SubmissionStatusResult,
  type SubmissionUploadToken,
  type VerifiedSubmission,
} from '@zappyo/validation';

import type { IpHasher } from '../../common/crypto/index.js';
import type { EmailNotifier } from '../../common/email/index.js';
import {
  BusinessRuleError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  RateLimitedError,
  ValidationError,
} from '../../common/errors/index.js';
import type { RequestContext } from '../../common/http/request-context.js';
import type { Clock } from '../../common/time/clock.js';
import { greetingNameOf, type AfterCommit, type SubmissionFlow } from './submission-flow.js';
import {
  hashSubmissionToken,
  issueSubmissionToken,
  submissionStatusUrl,
  verifyEmailUrl,
} from './submission-tokens.js';
import {
  addCreatedHistory,
  countRecentSubmissions,
  createSubmission,
  findDuplicateOf,
  findHistory,
  findLatestChangeRequest,
  findOrCreateDeveloper,
  findSubmission,
  findTermsRevision,
  findToken,
  listFiles,
  lockSubmission,
  markDeveloperVerified,
  moveStatus,
  updateSubmission,
  useToken,
  type SubmissionRow,
  type SubmissionTokenRow,
} from './submissions.repository.js';
import { megabytes, missingFileRoles } from './submissions.rules.js';

export interface SubmissionsService {
  config(): Promise<SubmissionsConfig>;
  create(
    body: CreateSubmissionBody,
    idempotencyKey: string,
    context: RequestContext,
  ): Promise<CreatedSubmission>;
  verifyEmail(token: string, context: RequestContext): Promise<VerifiedSubmission>;
  resendVerification(
    body: ResendSubmissionVerificationBody,
    context: RequestContext,
  ): Promise<void>;
  /** The submission an upload token is for; `403` when it is not valid for that submission. */
  authorizeUpload(submissionId: string, uploadToken: string): Promise<SubmissionRow>;
  uploadsFinished(
    submissionId: string,
    uploadToken: string,
    context: RequestContext,
  ): Promise<SubmissionStatusResult>;
  status(token: string): Promise<PublicSubmissionStatus>;
  newUploadToken(token: string): Promise<SubmissionUploadToken>;
}

export interface SubmissionsServiceDependencies {
  database: DatabaseClient;
  flow: SubmissionFlow;
  readSettings: () => Promise<SubmissionsSettings>;
  notifier: Pick<EmailNotifier, 'sendAfterCommit'>;
  hashIp: IpHasher;
  clock: Clock;
  webOrigin: string;
}

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const INVALID_LINK = 'This link is not valid or has expired. Ask for a new one.';
const STATUS_NOT_FOUND = 'This status link is not valid or has expired.';
const UPLOAD_FORBIDDEN = 'This upload link is not valid for this submission. Start again.';

/** `developer-terms@r<n>`. */
export function termsVersionOf(revision: number): string {
  return `developer-terms@r${String(revision)}`;
}

export function createSubmissionsService({
  database,
  flow,
  readSettings,
  notifier,
  hashIp,
  clock,
  webOrigin,
}: SubmissionsServiceDependencies): SubmissionsService {
  async function currentTermsVersion(): Promise<string | null> {
    const revision = await findTermsRevision(database, DEVELOPER_TERMS_PAGE_SLUG);
    return revision === null ? null : termsVersionOf(revision);
  }

  /** A valid token of this purpose, or `null` (unknown, wrong purpose, expired). */
  async function validToken(
    token: string,
    purpose: SubmissionTokenRow['purpose'],
  ): Promise<SubmissionTokenRow | null> {
    const row = await findToken(database, hashSubmissionToken(token));
    if (row === null || row.purpose !== purpose || row.expiresAt <= clock.now()) {
      return null;
    }
    return row;
  }

  /** Makes a verify link and returns the email it goes in, to send after the commit. */
  async function verifyEmailOf(
    transaction: Transaction,
    submission: SubmissionRow,
    requestId: string,
  ): Promise<AfterCommit> {
    const now = clock.now();
    const verify = await issueSubmissionToken(transaction, submission.id, 'EMAIL_VERIFY', now);
    const status = await issueSubmissionToken(transaction, submission.id, 'STATUS', now);
    const contactName = greetingNameOf(submission);
    return async () => {
      await notifier.sendAfterCommit(
        {
          template: 'submission-verify-email',
          to: submission.developer.email,
          dedupeKey: `submission-verify:${verify.id}`,
          variables: {
            contactName,
            gameTitle: submission.gameTitle,
            verifyUrl: verifyEmailUrl(webOrigin, verify.token),
            expiresAt: verify.expiresAt.toISOString(),
            statusUrl: submissionStatusUrl(webOrigin, status.token),
          },
        },
        { requestId },
      );
    };
  }

  async function filesOfSubmission(submissionId: string): Promise<SubmissionFileRole[]> {
    return (await listFiles(database, submissionId)).map((file) => file.role);
  }

  async function authorizeUpload(
    submissionId: string,
    uploadToken: string,
  ): Promise<SubmissionRow> {
    const row = await validToken(uploadToken, 'UPLOAD');
    if (row === null || row.submissionId !== submissionId) {
      throw new ForbiddenError('FORBIDDEN', UPLOAD_FORBIDDEN);
    }
    return row.submission;
  }

  return {
    async config() {
      const settings = await readSettings();
      const termsVersion = await currentTermsVersion();
      let closedReason: SubmissionsConfig['closedReason'] = null;
      if (!settings.isOpen) {
        closedReason = 'SWITCHED_OFF';
      } else if (termsVersion === null) {
        closedReason = 'TERMS_NOT_PUBLISHED';
      }
      return {
        isOpen: closedReason === null,
        closedReason,
        termsVersion,
        allowedGameTypes: settings.allowedGameTypes,
        maxZipBytes: megabytes(settings.maxZipSizeMb),
        maxImageBytes: megabytes(settings.maxImageSizeMb),
        maxScreenshots: settings.maxScreenshots,
        imageMimeTypes: [...SUBMISSION_IMAGE_MIME_TYPES],
      };
    },

    async create(body, idempotencyKey, context) {
      const settings = await readSettings();
      const termsVersion = await currentTermsVersion();
      if (!settings.isOpen || termsVersion === null) {
        throw new ForbiddenError(
          'SUBMISSIONS_CLOSED',
          'Game submissions are closed at the moment.',
          { reason: settings.isOpen ? 'TERMS_NOT_PUBLISHED' : 'SWITCHED_OFF' },
        );
      }
      if (body.termsVersion !== termsVersion) {
        throw new ConflictError(
          'TERMS_CHANGED',
          'The developer terms changed. Read them again and agree to the new version.',
          { currentVersion: termsVersion },
        );
      }
      if (!settings.allowedGameTypes.includes(body.gameType)) {
        throw new BusinessRuleError(
          'GAME_TYPE_NOT_ALLOWED',
          'We do not accept this type of game at the moment.',
          { allowedGameTypes: settings.allowedGameTypes },
        );
      }
      const email = body.email.toLowerCase();
      const now = clock.now();
      const recent = await countRecentSubmissions(
        database,
        email,
        new Date(now.getTime() - DAY_MS),
      );
      if (recent.count >= settings.maxPerEmailPerDay) {
        const freeAt = (recent.oldest?.getTime() ?? now.getTime()) + DAY_MS;
        throw new RateLimitedError(
          Math.max(1, Math.ceil((freeAt - now.getTime()) / 1000)),
          'You have sent as many games as we accept in one day. Try again tomorrow.',
          'SUBMISSION_LIMIT_REACHED',
        );
      }

      let result: { created: CreatedSubmission; sendVerify: AfterCommit };
      try {
        result = await runInTransaction(database, async (transaction) => {
          const developer = await findOrCreateDeveloper(transaction, {
            email,
            name: body.developerName,
            contactName: body.contactName,
            website: body.website === undefined || body.website === '' ? null : body.website,
          });
          const duplicateOf = developer.created
            ? null
            : await findDuplicateOf(transaction, developer.id, body.gameTitle);
          const { id } = await createSubmission(transaction, {
            developerId: developer.id,
            gameTitle: body.gameTitle,
            description: body.description,
            gameType: body.gameType,
            proposedCategories: body.proposedCategories,
            externalUrl:
              body.externalUrl === undefined || body.externalUrl === '' ? null : body.externalUrl,
            supportedDevices: body.supportedDevices,
            controls: body.controls,
            licenseInfo: body.licenseInfo,
            thirdPartySdkDetails: body.thirdPartySdkDetails,
            additionalNotes: body.additionalNotes,
            hasDistributionRights: body.hasDistributionRights,
            acceptedTermsAt: now,
            acceptedTermsVersion: termsVersion,
            expiresAt: new Date(now.getTime() + settings.unverifiedExpiryHours * HOUR_MS),
            idempotencyKey,
            duplicateOfSubmissionId: duplicateOf,
            ipHash: hashIp(context.ip),
          });
          await addCreatedHistory(transaction, id, 'submission-verify-email');
          const upload = await issueSubmissionToken(transaction, id, 'UPLOAD', now);
          const submission = await findSubmission(transaction, id);
          if (submission === null) {
            throw new Error('The new submission could not be read back.');
          }
          return {
            created: {
              submissionId: id,
              status: submission.status,
              uploadToken: upload.token,
              uploadTokenExpiresAt: upload.expiresAt.toISOString(),
            },
            sendVerify: await verifyEmailOf(transaction, submission, context.requestId),
          };
        });
      } catch (error) {
        // The same key got past the idempotency check twice at once: the first one wins.
        if (isUniqueConstraintError(error)) {
          throw new ConflictError(
            'IDEMPOTENCY_KEY_IN_PROGRESS',
            'This form was already sent. Wait a moment and check your email.',
          );
        }
        throw error;
      }
      await flow.runAfterCommit([result.sendVerify]);
      return result.created;
    },

    async verifyEmail(token, context) {
      const row = await validToken(token, 'EMAIL_VERIFY');
      if (row === null || row.usedAt !== null) {
        throw new ValidationError('INVALID_TOKEN', INVALID_LINK);
      }
      const roles = await filesOfSubmission(row.submissionId);
      const outcome = await runInTransaction(database, async (transaction) => {
        const submission = await lockSubmission(transaction, row.submissionId);
        if (
          submission === null ||
          submission.status !== 'PENDING_EMAIL_VERIFICATION' ||
          !(await useToken(transaction, row.id, clock.now()))
        ) {
          throw new ValidationError('INVALID_TOKEN', INVALID_LINK);
        }
        const now = clock.now();
        await markDeveloperVerified(transaction, submission.developerId, now);
        const filesComplete =
          submission.filesFinishedAt !== null &&
          missingFileRoles(submission.gameType, roles).length === 0;
        await updateSubmission(
          transaction,
          submission.id,
          { emailVerifiedAt: now, ...(filesComplete ? {} : { filesFinishedAt: null }) },
          now,
        );
        if (filesComplete) {
          const after = await flow.enterScanning(
            transaction,
            submission,
            'PENDING_EMAIL_VERIFICATION',
            context.requestId,
          );
          return { submission, status: 'SCANNING' as const, after };
        }
        await moveStatus(
          transaction,
          {
            submissionId: submission.id,
            from: 'PENDING_EMAIL_VERIFICATION',
            to: 'AWAITING_FILES',
            changedByAdminId: null,
            reason: '',
            emailKind: null,
          },
          now,
        );
        return { submission, status: 'AWAITING_FILES' as const, after: null };
      });
      if (outcome.after !== null) {
        await flow.runAfterCommit([outcome.after]);
      }
      return {
        submissionId: outcome.submission.id,
        status: outcome.status,
        gameTitle: outcome.submission.gameTitle,
      };
    },

    async resendVerification(body, context) {
      let submissionId: string;
      if ('token' in body) {
        const row = await findToken(database, hashSubmissionToken(body.token));
        if (row === null || row.purpose !== 'EMAIL_VERIFY') {
          throw new ValidationError('INVALID_TOKEN', INVALID_LINK);
        }
        submissionId = row.submissionId;
      } else {
        const row = await validToken(body.uploadToken, 'UPLOAD');
        if (row === null || row.submissionId !== body.submissionId) {
          throw new ForbiddenError('FORBIDDEN', UPLOAD_FORBIDDEN);
        }
        submissionId = row.submissionId;
      }
      const send = await runInTransaction(database, async (transaction) => {
        const submission = await lockSubmission(transaction, submissionId);
        if (submission?.status !== 'PENDING_EMAIL_VERIFICATION') {
          return null;
        }
        return verifyEmailOf(transaction, submission, context.requestId);
      });
      if (send !== null) {
        await flow.runAfterCommit([send]);
      }
    },

    authorizeUpload,

    async uploadsFinished(submissionId, uploadToken, context) {
      const authorized = await authorizeUpload(submissionId, uploadToken);
      const missing = missingFileRoles(authorized.gameType, await filesOfSubmission(submissionId));
      if (missing.length > 0) {
        throw new BusinessRuleError(
          'SUBMISSION_FILES_MISSING',
          'Some required files are missing. Upload them, then try again.',
          { missing },
        );
      }
      const outcome = await runInTransaction(database, async (transaction) => {
        const submission = await lockSubmission(transaction, submissionId);
        if (submission === null) {
          throw new NotFoundError('NOT_FOUND', 'This submission does not exist.');
        }
        const now = clock.now();
        switch (submission.status) {
          case 'PENDING_EMAIL_VERIFICATION':
            await updateSubmission(transaction, submissionId, { filesFinishedAt: now }, now);
            return { status: submission.status, after: null };
          case 'AWAITING_FILES':
          case 'CHANGES_REQUESTED': {
            await updateSubmission(transaction, submissionId, { filesFinishedAt: now }, now);
            const after = await flow.enterScanning(
              transaction,
              submission,
              submission.status,
              context.requestId,
            );
            return { status: 'SCANNING' as const, after };
          }
          default:
            throw new ConflictError(
              'INVALID_STATE_TRANSITION',
              'This submission no longer takes files.',
              { status: submission.status },
            );
        }
      });
      if (outcome.after !== null) {
        await flow.runAfterCommit([outcome.after]);
      }
      return { submissionId, status: outcome.status };
    },

    async status(token) {
      const row = await validToken(token, 'STATUS');
      if (row === null) {
        throw new NotFoundError('NOT_FOUND', STATUS_NOT_FOUND);
      }
      const { submission } = row;
      const [files, history, changeRequest] = await Promise.all([
        listFiles(database, submission.id),
        findHistory(database, submission.id),
        submission.status === 'CHANGES_REQUESTED'
          ? findLatestChangeRequest(database, submission.id)
          : Promise.resolve(null),
      ]);
      return {
        submissionId: submission.id,
        gameTitle: submission.gameTitle,
        gameType: submission.gameType,
        status: submission.status,
        submittedAt: submission.createdAt.toISOString(),
        updatedAt: submission.updatedAt.toISOString(),
        changeRequestMessage: changeRequest,
        rejectionReason: submission.status === 'REJECTED' ? submission.rejectionReason : null,
        canUpload: submission.status === 'CHANGES_REQUESTED',
        files: files
          .filter((file) => file.filesDeletedAt === null)
          .map((file) => ({
            id: file.id,
            role: file.role,
            fileName: file.fileName,
            sizeBytes: Number(file.sizeBytes),
          })),
        history: history.map((entry) => ({
          status: entry.toStatus,
          at: entry.createdAt.toISOString(),
        })),
      };
    },

    async newUploadToken(token) {
      const row = await validToken(token, 'STATUS');
      if (row === null) {
        throw new NotFoundError('NOT_FOUND', STATUS_NOT_FOUND);
      }
      if (row.submission.status !== 'CHANGES_REQUESTED') {
        throw new ConflictError(
          'INVALID_STATE_TRANSITION',
          'This submission does not take new files now.',
          { status: row.submission.status },
        );
      }
      const upload = await runInTransaction(database, async (transaction) =>
        issueSubmissionToken(transaction, row.submissionId, 'UPLOAD', clock.now()),
      );
      return {
        submissionId: row.submissionId,
        uploadToken: upload.token,
        expiresAt: upload.expiresAt.toISOString(),
      };
    },
  };
}
