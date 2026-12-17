/**
 * `scan-submission-file` (P6-BE-06, decision 0028 section 5): checks one file of a developer submission.
 *
 * - A **game ZIP** runs the Phase 2 stages (download, archive checks, ClamAV, extraction, file checks,
 *   detection, entry point, storing) with a submission destination instead of a game: the private preview
 *   build goes to `submissions/{submissionId}/builds/{previewBuildId}/` in the games bucket, which no game
 *   host can name. Nothing touches a game or its runtime configuration; the preview's runtime config (the
 *   defaults with what the build suggests, ads off) is kept in the file's scan result.
 * - An **icon or screenshot** is scanned by ClamAV, then decoded with sharp: the real type, the size and a
 *   WebP copy for the review screen (`submissions/{submissionId}/images/{fileId}.webp` in quarantine).
 *
 * Outcomes (`submission_files.scan_status`):
 * - `UNSAFE`: malware, an unsafe archive (`evil-*`), a forbidden file, or an image that does not decode. No
 *   preview; whatever was stored for it is deleted.
 * - `CLEAN`: safe. A ZIP gets `preview_status = READY`, or `FAILED` when it is safe but cannot run (no entry
 *   point, not a web build): it still goes to review with the problem shown.
 * - `FAILED`: the file could not be checked (a broken archive, a file the scanner cannot read, or every
 *   attempt failed). A reviewer sees the problem; nothing is previewable.
 *
 * After saving the result the job asks the API to finish the scan (`scan-finished`), which moves the
 * submission to `PENDING_REVIEW` or `REJECTED` and emails staff. Idempotent: a file already scanned is not
 * scanned again (the finish call is repeated, as a stopped run may have missed it); a file of a submission
 * that is not `SCANNING`, or whose files were deleted, is left alone. The quarantined upload stays: a
 * conversion builds the game from it.
 */
import { createHash } from 'node:crypto';
import { rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Readable } from 'node:stream';

import { StorageError, storageKeys } from '@zappyo/storage';
import {
  defaultRuntimeConfigOf,
  SCAN_SUBMISSION_FILE,
  SubmissionFileScanResultSchema,
  type BuildErrorCode,
  type BuildProcessingStage,
  type DetectionDetails,
  type GameType,
  type RuntimeConfig,
  type ScanResult,
  type SubmissionFileScanResult,
  type SubmissionPreviewStatus,
  type SubmissionScanLogEntry,
  type SubmissionScanStatus,
} from '@zappyo/validation';

import { defineJob, JobTimeoutError, type JobContext } from '../common/define-job.js';
import { newId } from '../common/new-id.js';
import { readSettings } from '../common/settings.js';
import {
  checkSubmissionImage,
  SubmissionImageError,
} from '../media-processing/submission-image.js';
import { hasKnownContentType } from './content-headers/index.js';
import { loadBuildView } from './engine-detection/index.js';
import { finalFailureOf } from './process-build.job.js';
import { BuildFailure, failed, rejected } from './stages/build-failure.js';
import {
  loadsZappyoSdk,
  memoryHintMb,
  needsCrossOriginIsolation,
  suggestAspectRatio,
} from './stages/configure.js';
import { detectBuild } from './stages/detect.js';
import { downloadUpload } from './stages/download.js';
import { extractArchive } from './stages/extract.js';
import { checkFiles } from './stages/file-check.js';
import {
  infectedFailure,
  scanExtractedFiles,
  scanForMalware,
  type MalwareResult,
} from './stages/malware-scan.js';
import { storeBuild } from './stages/store.js';
import { emptyFolder, removeWorkFolder, workFolderOf, type WorkFolder } from './work-folder.js';
import { checkArchive } from './zip-safety/index.js';

const MAX_LOG_MESSAGE = 1_000;
const MAX_LOG_ENTRIES = 100;
const MAX_LISTED = 500;
const MIB = 1024 * 1024;
const FINAL_SCAN_STATUSES: readonly SubmissionScanStatus[] = ['CLEAN', 'UNSAFE', 'FAILED'];
/** A safe ZIP that stops at one of these stages is still reviewed, without a preview. */
const AFTER_SAFETY_STAGES: readonly BuildProcessingStage[] = [
  'DETECT',
  'CONFIGURE',
  'STORE',
  'FINALIZE',
];

/** What one scan found, saved on the file row. */
interface ScanOutcome {
  scanStatus: Extract<SubmissionScanStatus, 'CLEAN' | 'UNSAFE' | 'FAILED'>;
  previewStatus: SubmissionPreviewStatus;
  result: SubmissionFileScanResult;
  /** Extra columns: the preview build's entry and engine, an image's real type and size. */
  columns: {
    previewEntryPoint?: string | null;
    previewEngine?: GameType | null;
    mimeType?: string;
    width?: number;
    height?: number;
    checksumSha256?: string;
  };
}

type FileRow = NonNullable<Awaited<ReturnType<typeof findFile>>>;

async function findFile(context: JobContext, fileId: string) {
  return context.database.submissionFile.findUnique({
    where: { id: fileId },
    select: {
      id: true,
      submissionId: true,
      role: true,
      fileName: true,
      storageKey: true,
      scanStatus: true,
      filesDeletedAt: true,
      previewBuildId: true,
      submission: { select: { status: true } },
      uploadSession: { select: { id: true, kind: true, declaredChecksumSha256: true } },
    },
  });
}

/** The scan log, kept in memory and saved with the result. */
function createScanLog(now: () => Date) {
  const entries: SubmissionScanLogEntry[] = [];
  return {
    entries,
    add(stage: BuildProcessingStage | null, message: string): void {
      if (entries.length < MAX_LOG_ENTRIES) {
        entries.push({
          stage,
          at: now().toISOString(),
          message: message.slice(0, MAX_LOG_MESSAGE),
        });
      }
    },
  };
}
type ScanLog = ReturnType<typeof createScanLog>;

function emptyResult(log: ScanLog): SubmissionFileScanResult {
  return {
    problem: null,
    checks: null,
    detection: null,
    fileCount: null,
    totalSizeBytes: null,
    previewRuntimeConfig: null,
    log: log.entries,
  };
}

function checksOf(
  malware: MalwareResult,
  files: Pick<ScanResult, 'forbiddenFiles' | 'unknownFileTypes' | 'findings'> | null,
  skipped: readonly string[],
): ScanResult {
  return {
    malware,
    forbiddenFiles: files?.forbiddenFiles ?? [],
    unknownFileTypes: files?.unknownFileTypes ?? [],
    findings: files?.findings ?? [],
    skippedFiles: skipped.slice(0, MAX_LISTED),
  };
}

function problemOf(code: BuildErrorCode, message: string): SubmissionFileScanResult['problem'] {
  return { code, message: message.slice(0, MAX_LOG_MESSAGE) };
}

export async function scanSubmissionFile(fileId: string, context: JobContext): Promise<void> {
  const { database, internalApi, logger, signal } = context;
  const file = await findFile(context, fileId);
  if (file === null) {
    logger.info('the submission file no longer exists; nothing to scan');
    return;
  }
  const work = workFolderOf(context.tempDir, fileId);
  const isScanning = file.submission.status === 'SCANNING';
  if (FINAL_SCAN_STATUSES.includes(file.scanStatus)) {
    await removeWorkFolder(work);
    if (isScanning) {
      // A stopped run may have saved the result without telling the API.
      await internalApi.submissionScanFinished(file.submissionId, signal);
    }
    logger.info({ scanStatus: file.scanStatus }, 'the file is already scanned; nothing to do');
    return;
  }
  if (!isScanning || file.filesDeletedAt !== null) {
    await removeWorkFolder(work);
    logger.info(
      { submissionStatus: file.submission.status },
      'the submission is not being scanned; nothing to do',
    );
    return;
  }

  await database.submissionFile.updateMany({
    where: { id: fileId, scanStatus: { in: ['PENDING', 'SCANNING'] } },
    data: {
      scanStatus: 'SCANNING',
      ...(file.role === 'GAME_ZIP' ? { previewStatus: 'PROCESSING' } : {}),
    },
  });
  const log = createScanLog(context.now);
  let outcome: ScanOutcome;
  try {
    outcome =
      file.role === 'GAME_ZIP'
        ? await scanArchive(file, work, log, context)
        : await scanImage(file, work, log, context);
  } catch (error) {
    const isShutdown = signal.aborted && !(signal.reason instanceof JobTimeoutError);
    if (isShutdown || context.attempt < SCAN_SUBMISSION_FILE.attempts) {
      throw error;
    }
    logger.error({ err: error }, 'submission file scan failed on its last attempt');
    const final = finalFailureOf(error);
    log.add(null, `Failed (${final.code}): ${final.message}`);
    await save(fileId, failedOutcome(log, final.code, final.message), context);
    await cleanUp(file, work, context, { deletePreview: true });
    await internalApi.submissionScanFinished(file.submissionId, signal);
    throw error;
  }
  await save(fileId, outcome, context);
  // A ZIP keeps its stored build only with a ready preview; an image keeps its copy only when clean.
  const keepsPreview =
    file.role === 'GAME_ZIP' ? outcome.previewStatus === 'READY' : outcome.scanStatus === 'CLEAN';
  await cleanUp(file, work, context, { deletePreview: !keepsPreview });
  logger.info(
    { scanStatus: outcome.scanStatus, previewStatus: outcome.previewStatus },
    'submission file scanned',
  );
  await internalApi.submissionScanFinished(file.submissionId, signal);
}

async function save(fileId: string, outcome: ScanOutcome, context: JobContext): Promise<void> {
  // Parsed before saving: the review screen reads this JSON back with the same schema.
  const result = SubmissionFileScanResultSchema.parse(outcome.result);
  await context.database.submissionFile.updateMany({
    where: { id: fileId, scanStatus: 'SCANNING' },
    data: {
      scanStatus: outcome.scanStatus,
      previewStatus: outcome.previewStatus,
      scanResult: result,
      ...outcome.columns,
    },
  });
}

function failedOutcome(log: ScanLog, code: BuildErrorCode, message: string): ScanOutcome {
  return {
    scanStatus: 'FAILED',
    previewStatus: 'NONE',
    result: { ...emptyResult(log), problem: problemOf(code, message) },
    columns: {},
  };
}

/** Removes the work folder and, when the file has no preview, whatever was stored for one. */
async function cleanUp(
  file: FileRow,
  work: WorkFolder,
  { storage, logger }: JobContext,
  remove: { deletePreview: boolean },
): Promise<void> {
  try {
    await removeWorkFolder(work);
    // `previewBuildIdFor` saves the id on the row object too, so a scan that just made one is seen here.
    const buildId = file.previewBuildId;
    if (remove.deletePreview && file.role === 'GAME_ZIP' && buildId !== null) {
      await storage.deletePrefix(
        'games',
        storageKeys.submissionBuildPrefix(file.submissionId, buildId),
      );
    }
    if (remove.deletePreview && file.role !== 'GAME_ZIP') {
      await storage.deleteObject(
        'quarantine',
        storageKeys.submissionImagePreview(file.submissionId, file.id),
      );
    }
  } catch (error) {
    logger.error({ err: error }, 'cleanup after a submission file scan failed');
  }
}

// ── Game ZIPs ─────────────────────────────────────────────────────────────────────────────────────────

async function scanArchive(
  file: FileRow,
  work: WorkFolder,
  log: ScanLog,
  context: JobContext,
): Promise<ScanOutcome> {
  const { database, storage, clamav, signal } = context;
  const upload = file.uploadSession;
  if (upload?.kind !== 'ZIP') {
    log.add(null, 'The file has no ZIP upload to scan.');
    return failedOutcome(log, 'PROCESSING_ERROR', 'The file has no ZIP upload to scan.');
  }
  const previewBuildId = await previewBuildIdFor(file, context);
  const limits = await readSettings(database, 'uploads');
  let stage: BuildProcessingStage = 'DOWNLOAD';
  let checks: ScanResult | null = null;
  let detection: DetectionDetails | null = null;

  async function enter(next: BuildProcessingStage): Promise<void> {
    signal.throwIfAborted();
    stage = next;
    // Touches `updated_at`, so the stuck-scan sweep sees the scan is alive.
    await database.submissionFile.updateMany({
      where: { id: file.id, scanStatus: 'SCANNING' },
      data: { previewStatus: 'PROCESSING' },
    });
  }

  try {
    await enter('DOWNLOAD');
    await downloadUpload(
      storage,
      {
        uploadSessionId: upload.id,
        kind: 'ZIP',
        manifest: [],
        declaredChecksumSha256: upload.declaredChecksumSha256,
      },
      work,
      signal,
    );
    log.add(stage, 'Copied the uploaded archive.');

    await enter('ARCHIVE_CHECK');
    const archive = await checkArchive(work.archive, limits);
    if (!archive.ok) {
      throw archive.code === 'INVALID_ARCHIVE'
        ? failed(archive.code, archive.message)
        : rejected(archive.code, archive.message);
    }
    log.add(
      stage,
      `The archive passed its checks: ${String(archive.fileCount)} files, ${String(archive.declaredBytes)} bytes.`,
    );

    await enter('MALWARE_SCAN');
    const archiveScan = await scanForMalware(clamav, work.archive, file.fileName);
    if (archiveScan.status === 'INFECTED') {
      checks = checksOf(archiveScan, null, []);
      throw infectedFailure(archiveScan);
    }
    log.add(stage, 'The malware scanner found nothing in the archive.');

    await enter('EXTRACT');
    await emptyFolder(work.files);
    const extracted = await extractArchive(work.archive, work.files, limits, { signal });
    if (!extracted.ok) {
      throw extracted.code === 'INVALID_ARCHIVE'
        ? failed(extracted.code, extracted.message)
        : rejected(extracted.code, extracted.message);
    }
    await rm(work.archive, { force: true });
    const paths = extracted.files.map((entry) => entry.path);
    log.add(
      stage,
      `Extracted ${String(extracted.files.length)} files (${String(extracted.totalBytes)} bytes).`,
    );

    await enter('FILE_CHECK');
    const fileChecks = await checkFiles(work.files, extracted.files, {
      forbiddenFileExtensions: limits.forbiddenFileExtensions,
      isKnownFileType: hasKnownContentType,
      allowedScriptHosts: [],
    });
    const fileScan = await scanExtractedFiles(clamav, work.files, paths, signal);
    checks = checksOf(fileScan, fileChecks, extracted.skipped);
    if (fileScan.status === 'INFECTED') {
      throw infectedFailure(fileScan);
    }
    if (fileChecks.rejection !== null) {
      throw rejected(fileChecks.rejection.code, fileChecks.rejection.message);
    }
    log.add(
      stage,
      `The files passed their checks (${String(fileChecks.findings.length)} advisory findings).`,
    );

    await enter('DETECT');
    const detected = await detectBuild(work.files, paths, null);
    detection = detected.detectionDetails;
    if (detected.failure !== null) {
      throw detected.failure;
    }
    const entryPoint = detected.entryPoint ?? '';
    log.add(
      stage,
      `The game starts at ${entryPoint}; it looks like ${detected.detectedGameType ?? 'an unknown engine'}.`,
    );

    await enter('CONFIGURE');
    const view = await loadBuildView(work.files, paths, entryPoint);
    const runtimeConfig = previewRuntimeConfigOf(
      defaultRuntimeConfigOf((await readSettings(database, 'games')).playerDefaults),
      suggestAspectRatio(view.entryHtml),
      memoryHintMb(detected.detectedGameType, extracted.files),
      loadsZappyoSdk(view),
    );
    log.add(
      stage,
      needsCrossOriginIsolation(view)
        ? 'The build seems to need cross-origin isolation; the preview runs without it.'
        : 'Preview settings suggested from the build.',
    );

    await enter('STORE');
    const stored = await storeBuild({
      storage,
      folder: work.files,
      files: extracted.files,
      keyOf: (path) => storageKeys.submissionBuildFile(file.submissionId, previewBuildId, path),
      crossOriginIsolated: false,
      afterBatch: async () => {
        signal.throwIfAborted();
        await Promise.resolve();
      },
    });
    const totalSizeBytes = stored.files.reduce((sum, entry) => sum + entry.sizeBytes, 0);
    log.add(stage, `Stored the preview: ${String(stored.files.length)} files.`);
    return {
      scanStatus: 'CLEAN',
      previewStatus: 'READY',
      result: {
        ...emptyResult(log),
        checks,
        detection,
        fileCount: stored.files.length,
        totalSizeBytes,
        previewRuntimeConfig: runtimeConfig,
      },
      columns: {
        previewEntryPoint: entryPoint,
        previewEngine: detected.detectedGameType,
      },
    };
  } catch (error) {
    if (!(error instanceof BuildFailure)) {
      throw error;
    }
    const label = error.status === 'REJECTED' ? 'Unsafe' : 'Failed';
    log.add(stage, `${label} (${error.code}): ${error.message}`);
    const result = {
      ...emptyResult(log),
      problem: problemOf(error.code, error.message),
      checks,
      detection,
    };
    if (error.status === 'REJECTED') {
      return { scanStatus: 'UNSAFE', previewStatus: 'NONE', result, columns: {} };
    }
    if (AFTER_SAFETY_STAGES.includes(stage)) {
      // Safe, but it cannot run here: reviewed without a preview.
      return { scanStatus: 'CLEAN', previewStatus: 'FAILED', result, columns: {} };
    }
    return { scanStatus: 'FAILED', previewStatus: 'NONE', result, columns: {} };
  }
}

/** The preview build's id: made once and saved, so a retry stores to the same place. */
async function previewBuildIdFor(file: FileRow, { database }: JobContext): Promise<string> {
  if (file.previewBuildId !== null) {
    return file.previewBuildId;
  }
  await database.submissionFile.updateMany({
    where: { id: file.id, previewBuildId: null },
    data: { previewBuildId: newId() },
  });
  const row = await database.submissionFile.findUniqueOrThrow({
    where: { id: file.id },
    select: { previewBuildId: true },
  });
  if (row.previewBuildId === null) {
    throw new Error('The preview build id was not saved.');
  }
  file.previewBuildId = row.previewBuildId;
  return row.previewBuildId;
}

/**
 * The defaults (the site's player defaults, settings group `games`), with what the build suggests. Ads and
 * saved progress stay off for a preview. A converted submission's game starts with this configuration.
 */
export function previewRuntimeConfigOf(
  defaults: RuntimeConfig,
  aspectRatio: string | null,
  minMemoryMb: number | null,
  usesSdk: boolean,
): RuntimeConfig {
  return {
    aspectRatio: aspectRatio ?? defaults.aspectRatio,
    orientation: defaults.orientation,
    isFullscreenAllowed: defaults.isFullscreenAllowed,
    isDesktopOnly: defaults.isDesktopOnly,
    loadingTimeoutSeconds: defaults.loadingTimeoutSeconds,
    iframePermissions: [],
    sandboxFlags: [],
    isCrossOriginIsolated: false,
    networkAllowlist: [],
    extraHeaders: { imageSources: [], mediaSources: [], fontSources: [] },
    runtimeParameters: {},
    sdkCapabilities: usesSdk ? ['LIFECYCLE'] : [],
    minMemoryMb,
    updatedAt: null,
  };
}

// ── Icons and screenshots ─────────────────────────────────────────────────────────────────────────────

async function scanImage(
  file: FileRow,
  work: WorkFolder,
  log: ScanLog,
  context: JobContext,
): Promise<ScanOutcome> {
  const { storage, clamav, database } = context;
  const settings = await readSettings(database, 'submissions');
  let body: Buffer;
  try {
    body = await readAll(
      await storage.getObjectStream('quarantine', file.storageKey),
      settings.maxImageSizeMb * MIB,
    );
  } catch (error) {
    if (error instanceof StorageError && error.code === 'NOT_FOUND') {
      const message = 'The uploaded image is no longer in quarantine. Upload it again.';
      log.add(null, message);
      return failedOutcome(log, 'PROCESSING_ERROR', message);
    }
    if (error instanceof ImageTooLargeError) {
      log.add(null, error.message);
      return failedOutcome(log, 'ARCHIVE_TOO_LARGE', error.message);
    }
    throw error;
  }
  const checksumSha256 = createHash('sha256').update(body).digest('hex');
  await emptyFolder(work.root);
  const localPath = join(work.root, 'image');
  await writeFile(localPath, body);
  let malware: MalwareResult;
  try {
    malware = await scanForMalware(clamav, localPath, file.fileName);
  } catch (error) {
    if (error instanceof BuildFailure) {
      log.add('MALWARE_SCAN', error.message);
      return failedOutcome(log, error.code, error.message);
    }
    throw error;
  }
  const checks = checksOf(malware, null, []);
  if (malware.status === 'INFECTED') {
    const failure = infectedFailure(malware);
    log.add('MALWARE_SCAN', failure.message);
    return {
      scanStatus: 'UNSAFE',
      previewStatus: 'NONE',
      result: { ...emptyResult(log), checks, problem: problemOf(failure.code, failure.message) },
      columns: { checksumSha256 },
    };
  }
  log.add('MALWARE_SCAN', 'The malware scanner found nothing in the image.');
  try {
    const image = await checkSubmissionImage(body);
    await storage.putObject(
      'quarantine',
      storageKeys.submissionImagePreview(file.submissionId, file.id),
      image.preview,
      { contentType: 'image/webp', cacheControl: 'private, no-store' },
    );
    log.add(
      'FILE_CHECK',
      `A ${image.mimeType} image, ${String(image.width)}×${String(image.height)} pixels.`,
    );
    return {
      scanStatus: 'CLEAN',
      previewStatus: 'NONE',
      result: { ...emptyResult(log), checks },
      columns: {
        mimeType: image.mimeType,
        width: image.width,
        height: image.height,
        checksumSha256,
      },
    };
  } catch (error) {
    if (!(error instanceof SubmissionImageError)) {
      throw error;
    }
    log.add('FILE_CHECK', error.message);
    return {
      scanStatus: 'UNSAFE',
      previewStatus: 'NONE',
      result: {
        ...emptyResult(log),
        checks,
        problem: problemOf('UNSAFE_FILE_TYPE', error.message),
      },
      columns: { checksumSha256 },
    };
  }
}

class ImageTooLargeError extends Error {
  constructor(limit: number) {
    super(`The image is larger than ${String(limit / MIB)} MB.`);
    this.name = 'ImageTooLargeError';
  }
}

async function readAll(stream: Readable, limit: number): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of stream) {
    if (Buffer.isBuffer(chunk)) {
      size += chunk.length;
      if (size > limit) {
        stream.destroy();
        throw new ImageTooLargeError(limit);
      }
      chunks.push(chunk);
    }
  }
  return Buffer.concat(chunks);
}

export const scanSubmissionFileJob = defineJob(SCAN_SUBMISSION_FILE, async ({ fileId }, context) =>
  scanSubmissionFile(fileId, context),
);
