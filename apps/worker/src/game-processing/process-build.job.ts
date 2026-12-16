/**
 * `process-build` (kyp/backend/game-pipeline.md, kyp/backend/decisions/BE-0004): runs the stages on one
 * build, in order, in the build's private work folder.
 *
 * - Before each stage the build row gets its status (`SCANNING`, then `PROCESSING`), the stage and a
 *   progress figure; after it, a line in `processing_log`.
 * - A retried job starts again at the saved stage, or earlier when the work folder lost an input
 *   (`resumeStageOf`). Every stage can run twice; `STORE` skips files already stored.
 * - Between stages, and between batches of files, the job checks for shutdown and for an admin's cancel.
 * - A `BuildFailure` ends the build `FAILED` or `REJECTED` at once. A cancel ends it `FAILED` /
 *   `CANCELLED`. Any other error is retried by BullMQ; when the last attempt fails, the build ends `FAILED`
 *   with a code that says why (`SCAN_UNAVAILABLE`, `STORAGE_UNAVAILABLE`, `PROCESSING_TIMEOUT`,
 *   `PROCESSING_ERROR`).
 * - A build that ends `FAILED` or `REJECTED` loses its work folder and whatever it stored in the games
 *   bucket. A `REJECTED` or `READY` build's upload is also deleted from quarantine; a `FAILED` one keeps
 *   it, so an admin can retry.
 * - A build that is not `QUEUED`, `SCANNING` or `PROCESSING` is left alone, so running the job again on a
 *   finished build does nothing beyond removing what a stopped run left behind.
 */
import { rm } from 'node:fs/promises';

import { StorageError, storageKeys } from '@zappyo/storage';
import {
  FolderManifestEntrySchema,
  PROCESS_BUILD,
  type BuildErrorCode,
  type BuildProcessingStage,
  type BuildStatus,
  type ScanResult,
} from '@zappyo/validation';
import { z } from 'zod';

import { defineJob, JobTimeoutError, type JobContext } from '../common/define-job.js';
import { readUploadsSettings } from '../common/uploads-settings.js';
import { ScannerUnavailableError } from '../security-scanning/clamav-client.js';
import { applyStoredHeaders } from './build-headers.js';
import { hasKnownContentType } from './content-headers/index.js';
import { loadBuildView } from './engine-detection/index.js';
import { BuildFailure, failed, rejected } from './stages/build-failure.js';
import { configureRuntime } from './stages/configure.js';
import { detectBuild } from './stages/detect.js';
import { downloadUpload } from './stages/download.js';
import { extractArchive } from './stages/extract.js';
import { checkFiles } from './stages/file-check.js';
import { manifestOf, writeManifest } from './stages/finalize.js';
import {
  infectedFailure,
  scanExtractedFiles,
  scanForMalware,
  type MalwareResult,
} from './stages/malware-scan.js';
import { storeBuild } from './stages/store.js';
import {
  contentsOf,
  emptyFolder,
  ExtractedStateSchema,
  readRecord,
  removeWorkFolder,
  resumeStageOf,
  stagesFor,
  StoredStateSchema,
  workFolderOf,
  writeRecord,
  type ExtractedState,
  type WorkFolder,
} from './work-folder.js';
import { checkArchive } from './zip-safety/index.js';

const ACTIVE_STATUSES: BuildStatus[] = ['QUEUED', 'SCANNING', 'PROCESSING'];
const SCANNING_STAGES: readonly BuildProcessingStage[] = [
  'DOWNLOAD',
  'ARCHIVE_CHECK',
  'MALWARE_SCAN',
];
/** The progress shown when a stage starts. `STORE` moves from its figure to `FINALIZE`'s by file. */
export const STAGE_PROGRESS: Readonly<Record<BuildProcessingStage, number>> = {
  DOWNLOAD: 0,
  ARCHIVE_CHECK: 10,
  MALWARE_SCAN: 15,
  EXTRACT: 25,
  FILE_CHECK: 40,
  DETECT: 55,
  CONFIGURE: 60,
  STORE: 62,
  FINALIZE: 98,
};
const MAX_LOG_MESSAGE = 1_000;
const MAX_LISTED = 500;

const ManifestSchema = z.array(FolderManifestEntrySchema);

/** An admin asked to cancel the build. */
class CancelRequested extends Error {
  constructor() {
    super('The build was cancelled.');
    this.name = 'CancelRequested';
  }
}

/** For tests: called after each stage finishes, so a test can stop the job there like a crash. */
export interface ProcessBuildHooks {
  afterStage?: (stage: BuildProcessingStage) => Promise<void> | void;
}

/** The code and message a build gets when every attempt failed with this error. */
export function finalFailureOf(error: unknown): { code: BuildErrorCode; message: string } {
  if (error instanceof ScannerUnavailableError) {
    return {
      code: 'SCAN_UNAVAILABLE',
      message:
        'The malware scanner could not be reached, so the build was not processed. Retry later.',
    };
  }
  if (error instanceof StorageError) {
    return {
      code: 'STORAGE_UNAVAILABLE',
      message: 'File storage could not be reached, so the build was not processed. Retry later.',
    };
  }
  if (error instanceof JobTimeoutError) {
    return {
      code: 'PROCESSING_TIMEOUT',
      message: 'Processing took longer than allowed. Make the build smaller, or retry.',
    };
  }
  return {
    code: 'PROCESSING_ERROR',
    message:
      'Something went wrong while processing the build. Retry; if it fails again, check the worker log.',
  };
}

export async function processBuild(
  buildId: string,
  context: JobContext,
  hooks: ProcessBuildHooks = {},
): Promise<void> {
  const { database, storage, clamav, logger, signal } = context;
  const build = await database.gameBuild.findUnique({
    where: { id: buildId },
    select: {
      id: true,
      gameId: true,
      status: true,
      processingStage: true,
      storagePrefix: true,
      game: {
        select: {
          gameKey: true,
          runtimeConfig: { select: { isCrossOriginIsolated: true, networkAllowlist: true } },
        },
      },
      uploadSession: {
        select: { id: true, kind: true, manifest: true, declaredChecksumSha256: true },
      },
    },
  });
  if (build === null) {
    logger.info('the build no longer exists; nothing to process');
    return;
  }
  const work = workFolderOf(context.tempDir, buildId);
  if (!ACTIVE_STATUSES.includes(build.status)) {
    // A job stopped between the build's last update and its cleanup can leave things behind: the work
    // folder, and the upload of a build that will never be processed again.
    await removeWorkFolder(work);
    if (build.uploadSession !== null && (build.status === 'READY' || build.status === 'REJECTED')) {
      await storage.deletePrefix('quarantine', storageKeys.uploadPrefix(build.uploadSession.id));
    }
    logger.info(
      { status: build.status },
      'the build is not waiting to be processed; nothing to do',
    );
    return;
  }
  const { gameId, game, storagePrefix } = build;
  const upload = build.uploadSession;

  async function log(stage: BuildProcessingStage | null, message: string): Promise<void> {
    const entry = {
      stage,
      at: context.now().toISOString(),
      message: message.slice(0, MAX_LOG_MESSAGE),
    };
    await database.$executeRaw`
      UPDATE game_builds
      SET processing_log = processing_log || ${JSON.stringify([entry])}::jsonb, updated_at = now()
      WHERE id = ${buildId}::uuid`;
  }

  async function update(data: Parameters<typeof database.gameBuild.updateMany>[0]['data']) {
    await database.gameBuild.updateMany({
      where: { id: buildId, status: { in: ACTIVE_STATUSES } },
      data,
    });
  }

  async function checkStop(): Promise<void> {
    signal.throwIfAborted();
    const row = await database.gameBuild.findUnique({
      where: { id: buildId },
      select: { isCancelRequested: true },
    });
    if (row?.isCancelRequested !== false) {
      throw new CancelRequested();
    }
  }

  /** Ends the build and removes what it left behind. Cleanup problems are logged, not thrown. */
  async function end(status: 'FAILED' | 'REJECTED', code: BuildErrorCode, message: string) {
    await update({ status, errorCode: code, errorMessage: message.slice(0, MAX_LOG_MESSAGE) });
    await log(null, `${status === 'REJECTED' ? 'Rejected' : 'Failed'} (${code}): ${message}`);
    logger.warn({ status, code }, 'build ended without being stored');
    await cleanUp({ deleteStored: true, deleteUpload: status === 'REJECTED' });
  }

  /**
   * Removes the work folder; the files stored in the games bucket when the build did not end `READY`; and
   * the upload in quarantine when it will never be processed again.
   */
  async function cleanUp(remove: { deleteStored: boolean; deleteUpload: boolean }): Promise<void> {
    try {
      await removeWorkFolder(work);
      if (remove.deleteStored) {
        await storage.deletePrefix('games', storagePrefix);
      }
      if (remove.deleteUpload && upload !== null) {
        await storage.deletePrefix('quarantine', storageKeys.uploadPrefix(upload.id));
      }
    } catch (error) {
      logger.error(
        { err: error },
        'cleanup after the build ended failed; the cleanup jobs retry it',
      );
    }
  }

  if (upload === null || upload.kind === 'SINGLE_FILE') {
    await end('FAILED', 'PROCESSING_ERROR', 'The build has no ZIP or folder upload to process.');
    return;
  }
  const { kind, id: uploadSessionId } = upload;
  const { manifest: uploadedManifest, declaredChecksumSha256 } = upload;
  const stages = stagesFor(kind);
  const first = resumeStageOf(build.processingStage, kind, await contentsOf(work));
  const limits = await readUploadsSettings(database);
  const crossOriginIsolated = game.runtimeConfig?.isCrossOriginIsolated ?? false;
  if (first !== 'DOWNLOAD' || build.processingStage !== null) {
    await log(first, `Continuing from ${first}.`);
  }

  async function extracted(): Promise<ExtractedState> {
    const state = await readRecord(work.extracted, ExtractedStateSchema);
    if (state === null) {
      throw new Error('The extracted file list is missing from the work folder.');
    }
    return state;
  }

  /** Runs one stage; returns its log line. */
  async function runStage(stage: BuildProcessingStage): Promise<string> {
    switch (stage) {
      case 'DOWNLOAD': {
        await downloadUpload(
          storage,
          {
            uploadSessionId,
            kind,
            manifest: kind === 'FOLDER' ? ManifestSchema.parse(uploadedManifest) : [],
            declaredChecksumSha256,
          },
          work,
          signal,
        );
        return kind === 'FOLDER' ? 'Copied the uploaded folder.' : 'Copied the uploaded archive.';
      }
      case 'ARCHIVE_CHECK': {
        const result = await checkArchive(work.archive, limits);
        if (!result.ok) {
          throw result.code === 'INVALID_ARCHIVE'
            ? failed(result.code, result.message)
            : rejected(result.code, result.message);
        }
        return `The archive passed its checks: ${String(result.fileCount)} files, ${String(result.declaredBytes)} bytes.`;
      }
      case 'MALWARE_SCAN': {
        const result = await scanForMalware(clamav, work.archive, 'the uploaded archive');
        if (result.status === 'INFECTED') {
          await update({ scanResult: scanResultOf(result, null, []) });
          throw infectedFailure(result);
        }
        return 'The malware scanner found nothing in the archive.';
      }
      case 'EXTRACT': {
        await emptyFolder(work.files);
        const result = await extractArchive(work.archive, work.files, limits, { signal });
        if (!result.ok) {
          throw result.code === 'INVALID_ARCHIVE'
            ? failed(result.code, result.message)
            : rejected(result.code, result.message);
        }
        await writeRecord(work.extracted, {
          files: result.files,
          skipped: result.skipped,
          strippedRoot: result.strippedRoot,
        });
        const root =
          result.strippedRoot === null
            ? ''
            : ` Removed the wrapping folder "${result.strippedRoot}".`;
        const skipped =
          result.skipped.length === 0
            ? ''
            : ` Left out ${String(result.skipped.length)} system files.`;
        return `Extracted ${String(result.files.length)} files (${String(result.totalBytes)} bytes).${root}${skipped}`;
      }
      case 'FILE_CHECK': {
        const state = await extracted();
        const files = await checkFiles(work.files, state.files, {
          forbiddenFileExtensions: limits.forbiddenFileExtensions,
          isKnownFileType: hasKnownContentType,
          allowedScriptHosts: game.runtimeConfig?.networkAllowlist ?? [],
        });
        const malware = await scanExtractedFiles(
          clamav,
          work.files,
          state.files.map((file) => file.path),
          signal,
        );
        await update({ scanResult: scanResultOf(malware, files, state.skipped) });
        if (malware.status === 'INFECTED') {
          throw infectedFailure(malware);
        }
        if (files.rejection !== null) {
          throw rejected(files.rejection.code, files.rejection.message);
        }
        return `The files passed their checks (${String(files.findings.length)} advisory findings, ${String(files.unknownFileTypes.length)} unknown file types).`;
      }
      case 'DETECT': {
        const state = await extracted();
        const current = await database.gameBuild.findUniqueOrThrow({
          where: { id: buildId },
          select: { entryPoint: true },
        });
        const result = await detectBuild(
          work.files,
          state.files.map((file) => file.path),
          current.entryPoint,
        );
        await update({
          ...(result.entryPoint === null ? {} : { entryPoint: result.entryPoint }),
          detectedGameType: result.detectedGameType,
          ...(result.detectionDetails === null
            ? {}
            : { detectionDetails: result.detectionDetails }),
        });
        if (result.failure !== null) {
          throw result.failure;
        }
        return `The game starts at ${result.entryPoint ?? ''}; it looks like ${result.detectedGameType ?? 'an unknown engine'}.`;
      }
      case 'CONFIGURE': {
        const state = await extracted();
        const current = await database.gameBuild.findUniqueOrThrow({
          where: { id: buildId },
          select: { entryPoint: true, detectedGameType: true, gameTypeOverride: true },
        });
        const view = await loadBuildView(
          work.files,
          state.files.map((file) => file.path),
          current.entryPoint,
        );
        const notes = await configureRuntime(database, {
          gameId,
          gameType: current.gameTypeOverride ?? current.detectedGameType,
          files: state.files,
          build: view,
        });
        return notes.join(' ');
      }
      case 'STORE': {
        const state = await extracted();
        const span = STAGE_PROGRESS.FINALIZE - STAGE_PROGRESS.STORE;
        const result = await storeBuild({
          storage,
          folder: work.files,
          files: state.files,
          keyOf: (path) => storageKeys.buildFile(game.gameKey, buildId, path),
          crossOriginIsolated,
          afterBatch: async (done) => {
            await checkStop();
            const share = state.files.length === 0 ? 1 : done / state.files.length;
            await update({ progressPercent: STAGE_PROGRESS.STORE + Math.floor(span * share) });
          },
        });
        await writeRecord(work.stored, { files: result.files });
        return `Stored ${String(result.files.length)} files (${String(result.uploaded)} sent, ${String(result.files.length - result.uploaded)} already stored).`;
      }
      case 'FINALIZE': {
        const stored = await readRecord(work.stored, StoredStateSchema);
        const current = await database.gameBuild.findUniqueOrThrow({
          where: { id: buildId },
          select: {
            entryPoint: true,
            game: { select: { runtimeConfig: { select: { isCrossOriginIsolated: true } } } },
          },
        });
        if (stored === null || current.entryPoint === null) {
          throw new Error('The stored file list or the entry point is missing.');
        }
        // The isolation setting may have changed since STORE. An `apply-build-headers` job queued for that
        // change may have run out of retries while this build was processed, so the build fixes itself.
        const isolatedNow = current.game.runtimeConfig?.isCrossOriginIsolated ?? false;
        const rewritten =
          isolatedNow === crossOriginIsolated
            ? 0
            : await applyStoredHeaders({
                storage,
                gameKey: game.gameKey,
                buildId,
                files: stored.files,
                crossOriginIsolated: isolatedNow,
              });
        const manifest = manifestOf(
          {
            buildId,
            gameId,
            gameKey: game.gameKey,
            entryPoint: current.entryPoint,
          },
          stored.files,
          context.now(),
        );
        await writeManifest(storage, manifest);
        await update({
          status: 'READY',
          progressPercent: 100,
          fileCount: manifest.fileCount,
          totalSizeBytes: BigInt(manifest.totalSizeBytes),
          errorCode: null,
          errorMessage: null,
          processedAt: context.now(),
        });
        const headerNote =
          rewritten === 0
            ? ''
            : ` Headers rewritten for the new isolation setting (${String(rewritten)} files).`;
        return `Ready: ${String(manifest.fileCount)} files, ${String(manifest.totalSizeBytes)} bytes.${headerNote}`;
      }
    }
  }

  try {
    for (const stage of stages.slice(stages.indexOf(first))) {
      await checkStop();
      await update({
        status: SCANNING_STAGES.includes(stage) ? 'SCANNING' : 'PROCESSING',
        processingStage: stage,
        progressPercent: STAGE_PROGRESS[stage],
      });
      await log(stage, await runStage(stage));
      if (stage === 'EXTRACT') {
        // The files are out; the archive is not needed again and the temp disk is limited.
        await removeArchive(work);
      }
      await hooks.afterStage?.(stage);
    }
  } catch (error) {
    if (error instanceof BuildFailure) {
      await end(error.status, error.code, error.message);
      return;
    }
    if (error instanceof CancelRequested) {
      await end('FAILED', 'CANCELLED', 'An admin cancelled the build.');
      return;
    }
    const isShutdown = signal.aborted && !(signal.reason instanceof JobTimeoutError);
    if (!isShutdown && context.attempt >= PROCESS_BUILD.attempts) {
      const final = finalFailureOf(error);
      logger.error({ err: error }, 'build failed on its last attempt');
      await end('FAILED', final.code, final.message);
    }
    throw error;
  }
  await cleanUp({ deleteStored: false, deleteUpload: true });
  logger.info('build ready');
}

async function removeArchive(work: WorkFolder): Promise<void> {
  await rm(work.archive, { force: true });
}

function scanResultOf(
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

export const processBuildJob = defineJob(PROCESS_BUILD, async ({ buildId }, context) =>
  processBuild(buildId, context),
);
