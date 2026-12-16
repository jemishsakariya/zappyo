/**
 * Database queries for developer submissions (`game_submissions` and the tables around it,
 * kyp/backend/database-design.md section 7). Methods that change data take the caller's transaction.
 *
 * Every status change goes through `moveStatus`: one `UPDATE … WHERE status = <expected>` plus one history
 * row, so two people acting at once get one success (decision 0028 section 1).
 */
import type { DatabaseClient, Transaction } from '@zappyo/database';
import type {
  GameType,
  SUBMISSION_SORT_FIELDS,
  SubmissionFileRole,
  SubmissionStatus,
  SubmissionTokenPurpose,
} from '@zappyo/validation';

import type { PageWindow } from '../../common/http/paginate.js';

export type Database = DatabaseClient | Transaction;

const ADMIN_SELECT = { id: true, displayName: true } as const;

const SUBMISSION_INCLUDE = { developer: true } as const;

async function findSubmissionRow(database: Database, submissionId: string) {
  return database.gameSubmission.findUnique({
    where: { id: submissionId },
    include: SUBMISSION_INCLUDE,
  });
}

async function findDetailRow(database: Database, submissionId: string) {
  return database.gameSubmission.findUnique({
    where: { id: submissionId },
    include: {
      ...SUBMISSION_INCLUDE,
      files: { orderBy: [{ role: 'asc' }, { sortOrder: 'asc' }, { createdAt: 'asc' }] },
      reviews: {
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        include: { adminUser: { select: ADMIN_SELECT } },
      },
      statusHistory: {
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        include: { changedByAdmin: { select: ADMIN_SELECT } },
      },
    },
  });
}

async function findListRows(
  database: Database,
  where: SubmissionWhere,
  sort: SubmissionFilter['sort'],
  window: PageWindow,
) {
  return database.gameSubmission.findMany({
    where,
    include: { ...SUBMISSION_INCLUDE, files: { select: { scanStatus: true } } },
    orderBy: [{ [sort.field]: sort.direction }, { id: sort.direction }],
    skip: window.skip,
    take: window.take,
  });
}

async function findFileRow(database: Database, fileId: string) {
  return database.submissionFile.findUnique({ where: { id: fileId } });
}

async function findTokenRow(database: Database, tokenHash: string) {
  return database.submissionToken.findUnique({
    where: { tokenHash },
    include: { submission: { include: SUBMISSION_INCLUDE } },
  });
}

async function findUploadSessionRow(database: Database, uploadSessionId: string) {
  return database.uploadSession.findUnique({ where: { id: uploadSessionId } });
}

export type SubmissionRow = NonNullable<Awaited<ReturnType<typeof findSubmissionRow>>>;
export type SubmissionDetailRow = NonNullable<Awaited<ReturnType<typeof findDetailRow>>>;
export type SubmissionListRow = Awaited<ReturnType<typeof findListRows>>[number];
export type SubmissionFileRow = NonNullable<Awaited<ReturnType<typeof findFileRow>>>;
export type SubmissionTokenRow = NonNullable<Awaited<ReturnType<typeof findTokenRow>>>;
export type SubmissionUploadSessionRow = NonNullable<
  Awaited<ReturnType<typeof findUploadSessionRow>>
>;

type SubmissionWhere = NonNullable<
  NonNullable<Parameters<DatabaseClient['gameSubmission']['findMany']>[0]>['where']
>;

export interface SubmissionFilter {
  status?: SubmissionStatus | undefined;
  gameType?: GameType | undefined;
  developerId?: string | undefined;
  q?: string | undefined;
  /** Created on or after. */
  from?: Date | undefined;
  /** Created before. */
  before?: Date | undefined;
  sort: { field: (typeof SUBMISSION_SORT_FIELDS)[number]; direction: 'asc' | 'desc' };
}

export interface NewSubmission {
  developerId: string;
  gameTitle: string;
  description: string;
  gameType: GameType;
  proposedCategories: string[];
  externalUrl: string | null;
  supportedDevices: string[];
  controls: string;
  licenseInfo: string;
  thirdPartySdkDetails: string;
  additionalNotes: string;
  hasDistributionRights: boolean;
  acceptedTermsAt: Date;
  acceptedTermsVersion: string;
  expiresAt: Date;
  idempotencyKey: string;
  duplicateOfSubmissionId: string | null;
  ipHash: string;
}

/** Columns a status move may write beside the status. */
export interface StatusMoveChange {
  emailVerifiedAt?: Date;
  filesFinishedAt?: Date | null;
  expiresAt?: Date | null;
  previewKey?: string;
  rejectionReason?: string | null;
  convertedGameId?: string;
}

export interface StatusMove {
  submissionId: string;
  from: SubmissionStatus;
  to: SubmissionStatus;
  changedByAdminId: string | null;
  reason: string;
  /** The developer email this move queues (its template name), if any. */
  emailKind: string | null;
  change?: StatusMoveChange;
}

export interface NewSubmissionFile {
  submissionId: string;
  role: SubmissionFileRole;
  uploadSessionId: string;
  storageKey: string;
  fileName: string;
  sizeBytes: bigint;
  checksumSha256: string | null;
  sortOrder: number;
  mimeType: string | null;
}

export async function findSubmission(
  database: Database,
  submissionId: string,
): Promise<SubmissionRow | null> {
  return findSubmissionRow(database, submissionId);
}

/** Locks the submission row until the transaction ends; `null` when it does not exist. */
export async function lockSubmission(
  transaction: Transaction,
  submissionId: string,
): Promise<SubmissionRow | null> {
  const rows = await transaction.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM game_submissions WHERE id = ${submissionId}::uuid FOR UPDATE`;
  return rows.length === 0 ? null : findSubmissionRow(transaction, submissionId);
}

export async function findSubmissionDetail(
  database: Database,
  submissionId: string,
): Promise<SubmissionDetailRow | null> {
  return findDetailRow(database, submissionId);
}

function whereOf(filter: SubmissionFilter): SubmissionWhere {
  const created = {
    ...(filter.from === undefined ? {} : { gte: filter.from }),
    ...(filter.before === undefined ? {} : { lt: filter.before }),
  };
  return {
    ...(filter.status === undefined ? {} : { status: filter.status }),
    ...(filter.gameType === undefined ? {} : { gameType: filter.gameType }),
    ...(filter.developerId === undefined ? {} : { developerId: filter.developerId }),
    ...(Object.keys(created).length === 0 ? {} : { createdAt: created }),
    ...(filter.q === undefined
      ? {}
      : {
          OR: [
            { gameTitle: { contains: filter.q, mode: 'insensitive' } },
            { developer: { name: { contains: filter.q, mode: 'insensitive' } } },
            { developer: { email: { contains: filter.q.toLowerCase() } } },
          ],
        }),
  };
}

export async function listSubmissions(
  database: DatabaseClient,
  filter: SubmissionFilter,
  window: PageWindow,
): Promise<{ items: SubmissionListRow[]; total: number }> {
  const where = whereOf(filter);
  const [items, total] = await Promise.all([
    findListRows(database, where, filter.sort, window),
    database.gameSubmission.count({ where }),
  ]);
  return { items, total };
}

/** The newest revision of the published `developer-terms` page; `null` while it is not published. */
export async function findTermsRevision(
  database: Database,
  pageSlug: string,
): Promise<number | null> {
  const page = await database.contentPage.findFirst({
    where: { slug: pageSlug, status: 'PUBLISHED', publishedAt: { not: null }, deletedAt: null },
    select: { id: true },
  });
  if (page === null) {
    return null;
  }
  const { _max } = await database.contentRevision.aggregate({
    where: { entityType: 'CONTENT_PAGE', entityId: page.id },
    _max: { revisionNumber: true },
  });
  return _max.revisionNumber ?? null;
}

/** How many submissions the developer with this email sent since `since`, and the oldest of them. */
export async function countRecentSubmissions(
  database: Database,
  email: string,
  since: Date,
): Promise<{ count: number; oldest: Date | null }> {
  const where = { developer: { email, deletedAt: null }, createdAt: { gte: since } };
  const [count, oldest] = await Promise.all([
    database.gameSubmission.count({ where }),
    database.gameSubmission.findFirst({
      where,
      orderBy: { createdAt: 'asc' },
      select: { createdAt: true },
    }),
  ]);
  return { count, oldest: oldest?.createdAt ?? null };
}

/** The developer with this (lowercase) email, created with the form's details when there is none. */
export async function findOrCreateDeveloper(
  transaction: Transaction,
  developer: { email: string; name: string; contactName: string; website: string | null },
): Promise<{ id: string; created: boolean }> {
  const existing = await transaction.developer.findFirst({
    where: { email: developer.email, deletedAt: null },
    select: { id: true },
  });
  if (existing !== null) {
    return { id: existing.id, created: false };
  }
  const created = await transaction.developer.create({ data: developer, select: { id: true } });
  return { id: created.id, created: true };
}

/** The developer's earlier submission with the same title (ignoring case), the newest first. */
export async function findDuplicateOf(
  transaction: Transaction,
  developerId: string,
  gameTitle: string,
): Promise<string | null> {
  const found = await transaction.gameSubmission.findFirst({
    where: { developerId, gameTitle: { equals: gameTitle, mode: 'insensitive' } },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    select: { id: true },
  });
  return found?.id ?? null;
}

export async function createSubmission(
  transaction: Transaction,
  submission: NewSubmission,
): Promise<{ id: string; status: SubmissionStatus }> {
  return transaction.gameSubmission.create({
    data: submission,
    select: { id: true, status: true },
  });
}

/** The first history row: the submission was created. */
export async function addCreatedHistory(
  transaction: Transaction,
  submissionId: string,
  emailKind: string,
): Promise<void> {
  await transaction.submissionStatusHistory.create({
    data: {
      submissionId,
      fromStatus: null,
      toStatus: 'PENDING_EMAIL_VERIFICATION',
      reason: '',
      emailKind,
    },
  });
}

/**
 * Moves the submission if it still has `from`, and writes the history row. Returns the history row's id,
 * or `null` when someone else moved it first.
 */
export async function moveStatus(
  transaction: Transaction,
  move: StatusMove,
  now: Date,
): Promise<string | null> {
  const { count } = await transaction.gameSubmission.updateMany({
    where: { id: move.submissionId, status: move.from },
    data: { ...move.change, status: move.to, updatedAt: now },
  });
  if (count !== 1) {
    return null;
  }
  const history = await transaction.submissionStatusHistory.create({
    data: {
      submissionId: move.submissionId,
      fromStatus: move.from,
      toStatus: move.to,
      changedByAdminId: move.changedByAdminId,
      reason: move.reason,
      emailKind: move.emailKind,
      createdAt: now,
    },
    select: { id: true },
  });
  return history.id;
}

/** Writes columns that are not the status (verification time, files finished). */
export async function updateSubmission(
  transaction: Transaction,
  submissionId: string,
  change: StatusMoveChange,
  now: Date,
): Promise<void> {
  await transaction.gameSubmission.update({
    where: { id: submissionId },
    data: { ...change, updatedAt: now },
  });
}

export async function markDeveloperVerified(
  transaction: Transaction,
  developerId: string,
  now: Date,
): Promise<void> {
  await transaction.developer.updateMany({
    where: { id: developerId, isEmailVerified: false },
    data: { isEmailVerified: true, emailVerifiedAt: now },
  });
}

export async function isPreviewKeyTaken(database: Database, previewKey: string): Promise<boolean> {
  const [game, submission] = await Promise.all([
    database.game.findUnique({ where: { gameKey: previewKey }, select: { id: true } }),
    database.gameSubmission.findUnique({ where: { previewKey }, select: { id: true } }),
  ]);
  return game !== null || submission !== null;
}

// ── Tokens ────────────────────────────────────────────────────────────────────────────────────────────

export async function createToken(
  transaction: Transaction,
  token: {
    submissionId: string;
    purpose: SubmissionTokenPurpose;
    tokenHash: string;
    expiresAt: Date;
  },
): Promise<{ id: string }> {
  return transaction.submissionToken.create({ data: token, select: { id: true } });
}

export async function findToken(
  database: Database,
  tokenHash: string,
): Promise<SubmissionTokenRow | null> {
  return findTokenRow(database, tokenHash);
}

/** Marks a single-use token used; `false` when it was used already. */
export async function useToken(
  transaction: Transaction,
  tokenId: string,
  now: Date,
): Promise<boolean> {
  const { count } = await transaction.submissionToken.updateMany({
    where: { id: tokenId, usedAt: null },
    data: { usedAt: now },
  });
  return count === 1;
}

// ── Files ─────────────────────────────────────────────────────────────────────────────────────────────

export async function findFile(
  database: Database,
  fileId: string,
): Promise<SubmissionFileRow | null> {
  return findFileRow(database, fileId);
}

export async function listFiles(
  database: Database,
  submissionId: string,
): Promise<SubmissionFileRow[]> {
  return database.submissionFile.findMany({
    where: { submissionId },
    orderBy: [{ role: 'asc' }, { sortOrder: 'asc' }, { createdAt: 'asc' }],
  });
}

export async function findFilesOfRole(
  database: Database,
  submissionId: string,
  role: SubmissionFileRole,
): Promise<SubmissionFileRow[]> {
  return database.submissionFile.findMany({ where: { submissionId, role } });
}

export async function createFile(
  transaction: Transaction,
  file: NewSubmissionFile,
): Promise<{ id: string }> {
  return transaction.submissionFile.create({ data: file, select: { id: true } });
}

export async function deleteFile(transaction: Transaction, fileId: string): Promise<void> {
  await transaction.submissionFile.delete({ where: { id: fileId } });
}

/** Files waiting for their scan. */
export async function findPendingFileIds(
  database: Database,
  submissionId: string,
): Promise<string[]> {
  const rows = await database.submissionFile.findMany({
    where: { submissionId, scanStatus: 'PENDING' },
    select: { id: true },
    orderBy: { createdAt: 'asc' },
  });
  return rows.map((row) => row.id);
}

/** Unscanned files of submissions `SCANNING`, not changed since `before`. */
export async function findStuckScans(
  database: Database,
  before: Date,
): Promise<Array<{ id: string; submissionId: string }>> {
  return database.submissionFile.findMany({
    where: {
      scanStatus: { in: ['PENDING', 'SCANNING'] },
      updatedAt: { lt: before },
      submission: { status: 'SCANNING' },
    },
    select: { id: true, submissionId: true },
    orderBy: { updatedAt: 'asc' },
    take: 200,
  });
}

/** Submissions `SCANNING` since before `before` whose files are all scanned. */
export async function findFinishedScans(database: Database, before: Date): Promise<string[]> {
  const rows = await database.gameSubmission.findMany({
    where: {
      status: 'SCANNING',
      updatedAt: { lt: before },
      files: { none: { scanStatus: { in: ['PENDING', 'SCANNING'] } } },
    },
    select: { id: true },
    take: 200,
  });
  return rows.map((row) => row.id);
}

export async function markFilesDeleted(
  transaction: Transaction,
  submissionId: string,
  now: Date,
): Promise<void> {
  await transaction.submissionFile.updateMany({
    where: { submissionId, filesDeletedAt: null },
    data: { filesDeletedAt: now },
  });
}

// ── Upload sessions ───────────────────────────────────────────────────────────────────────────────────

export async function findUploadSession(
  database: Database,
  uploadSessionId: string,
): Promise<SubmissionUploadSessionRow | null> {
  return findUploadSessionRow(database, uploadSessionId);
}

/** Open, unexpired screenshot uploads of a submission. */
export async function countOpenUploads(
  database: Database,
  submissionId: string,
  role: SubmissionFileRole,
  now: Date,
): Promise<number> {
  return database.uploadSession.count({
    where: { submissionId, submissionFileRole: role, status: 'OPEN', expiresAt: { gt: now } },
  });
}

export async function countFiles(
  database: Database,
  submissionId: string,
  role: SubmissionFileRole,
): Promise<number> {
  return database.submissionFile.count({ where: { submissionId, role } });
}

export async function nextSortOrder(
  transaction: Transaction,
  submissionId: string,
  role: SubmissionFileRole,
): Promise<number> {
  const { _max } = await transaction.submissionFile.aggregate({
    where: { submissionId, role },
    _max: { sortOrder: true },
  });
  return _max.sortOrder === null ? 0 : _max.sortOrder + 1;
}

export async function createUploadSession(
  transaction: Transaction,
  session: {
    submissionId: string;
    role: SubmissionFileRole;
    kind: 'ZIP' | 'SINGLE_FILE';
    fileName: string;
    declaredSizeBytes: bigint;
    declaredChecksumSha256: string | null;
    expiresAt: Date;
  },
  storageKeyOf: (uploadSessionId: string) => string,
): Promise<SubmissionUploadSessionRow> {
  // The key holds the session id, which the database row gives: create, then set the key.
  const created = await transaction.uploadSession.create({
    data: {
      purpose: 'SUBMISSION_FILE',
      kind: session.kind,
      submissionId: session.submissionId,
      submissionFileRole: session.role,
      fileName: session.fileName,
      declaredSizeBytes: session.declaredSizeBytes,
      declaredChecksumSha256: session.declaredChecksumSha256,
      expiresAt: session.expiresAt,
      storageKey: '',
    },
    select: { id: true },
  });
  return transaction.uploadSession.update({
    where: { id: created.id },
    data: { storageKey: storageKeyOf(created.id) },
  });
}

export async function setMultipartUploadId(
  database: Database,
  uploadSessionId: string,
  multipartUploadId: string,
): Promise<void> {
  await database.uploadSession.update({
    where: { id: uploadSessionId },
    data: { multipartUploadId },
  });
}

/** Moves an `OPEN` session to `status`; `false` when it was no longer open. */
export async function closeUploadIfOpen(
  database: Database,
  uploadSessionId: string,
  status: 'COMPLETED' | 'ABORTED',
  now: Date,
): Promise<boolean> {
  const { count } = await database.uploadSession.updateMany({
    where: { id: uploadSessionId, status: 'OPEN' },
    data: { status, ...(status === 'COMPLETED' ? { completedAt: now } : {}) },
  });
  return count === 1;
}

/** Every upload session of a submission, for deleting its files. */
export async function findUploadSessionIds(
  database: Database,
  submissionId: string,
): Promise<string[]> {
  const rows = await database.uploadSession.findMany({
    where: { submissionId },
    select: { id: true },
  });
  return rows.map((row) => row.id);
}

// ── Reviews ───────────────────────────────────────────────────────────────────────────────────────────

export async function addReview(
  transaction: Transaction,
  review: {
    submissionId: string;
    adminUserId: string;
    kind: 'NOTE' | 'REQUEST_CHANGES' | 'APPROVE' | 'REJECT';
    message: string;
    isInternal: boolean;
  },
  now: Date,
): Promise<void> {
  await transaction.submissionReview.create({ data: { ...review, createdAt: now } });
}

/** The newest change request's message. */
export async function findLatestChangeRequest(
  database: Database,
  submissionId: string,
): Promise<string | null> {
  const row = await database.submissionReview.findFirst({
    where: { submissionId, kind: 'REQUEST_CHANGES' },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    select: { message: true },
  });
  return row?.message ?? null;
}

export async function findHistory(
  database: Database,
  submissionId: string,
): Promise<Array<{ toStatus: SubmissionStatus; createdAt: Date }>> {
  return database.submissionStatusHistory.findMany({
    where: { submissionId },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { toStatus: true, createdAt: true },
  });
}

// ── Conversion (P6-BE-11) ─────────────────────────────────────────────────────────────────────────────

/** The converted game's first build, `QUEUED` from the submission's ZIP upload. */
export async function createConvertedBuild(
  transaction: Transaction,
  build: {
    gameId: string;
    uploadSessionId: string;
    checksumSha256: string | null;
    uploadedByAdminId: string;
  },
  storagePrefixOf: (buildId: string) => string,
): Promise<{ id: string }> {
  // The prefix holds the build id, which the database row gives: create, then set the prefix.
  const created = await transaction.gameBuild.create({
    data: { ...build, versionNumber: 1, status: 'QUEUED', storagePrefix: '' },
    select: { id: true },
  });
  await transaction.gameBuild.update({
    where: { id: created.id },
    data: { storagePrefix: storagePrefixOf(created.id) },
  });
  return created;
}

/** A `PROCESSING` media asset for a submitted image; its original is copied in after the commit. */
export async function createConvertedMediaAsset(
  transaction: Transaction,
  asset: {
    originalFileName: string;
    mimeType: string;
    sizeBytes: bigint;
    checksumSha256: string;
    uploadedByAdminId: string;
  },
  storagePrefixOf: (mediaAssetId: string, createdAt: Date) => string,
): Promise<{ id: string; createdAt: Date }> {
  const created = await transaction.mediaAsset.create({
    data: { ...asset, kind: 'IMAGE', status: 'PROCESSING', storagePrefix: '' },
    select: { id: true, createdAt: true },
  });
  await transaction.mediaAsset.update({
    where: { id: created.id },
    data: { storagePrefix: storagePrefixOf(created.id, created.createdAt) },
  });
  return created;
}

/**
 * After a conversion: the images now live in media and their uploads are gone; the game ZIP's upload
 * belongs to the new build (process-build deletes it), and its preview build is gone.
 */
export async function markConvertedFiles(
  database: Database,
  submissionId: string,
  now: Date,
): Promise<void> {
  await database.submissionFile.updateMany({
    where: { submissionId, role: { not: 'GAME_ZIP' }, filesDeletedAt: null },
    data: { filesDeletedAt: now },
  });
  await database.submissionFile.updateMany({
    where: { submissionId, role: 'GAME_ZIP' },
    data: { previewStatus: 'NONE' },
  });
}
