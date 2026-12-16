/** Jobs of the `game-processing` queue (kyp/backend/jobs-and-worker.md section 4). Payloads carry ids only. */
import { z } from 'zod';

import { CalendarDateSchema } from '../common/formats.js';
import { IdSchema } from '../common/ids.js';
import { GAME_KEY_PATTERN } from '../games/game-enums.js';
import { defineJobSpec, stableJobId } from './job-spec.js';

const SECOND_MS = 1_000;
const MINUTE_MS = 60 * SECOND_MS;

const BuildPayloadSchema = z.strictObject({ buildId: IdSchema });
const GamePayloadSchema = z.strictObject({ gameId: IdSchema });

/** Runs the staged pipeline of game-pipeline.md on one build (BE-0004). */
export const PROCESS_BUILD = defineJobSpec({
  name: 'process-build',
  queue: 'game-processing',
  payload: BuildPayloadSchema,
  attempts: 5,
  backoff: { type: 'exponential', delayMs: 30 * SECOND_MS },
  timeoutMs: 60 * MINUTE_MS,
  jobId: (payload) => stableJobId('process-build', payload.buildId),
});

/** Rewrites the stored headers of a build after its runtime config changed. */
export const APPLY_BUILD_HEADERS = defineJobSpec({
  name: 'apply-build-headers',
  queue: 'game-processing',
  payload: BuildPayloadSchema,
  attempts: 5,
  backoff: { type: 'exponential', delayMs: 30 * SECOND_MS },
  timeoutMs: 30 * MINUTE_MS,
  jobId: (payload) => stableJobId('apply-build-headers', payload.buildId),
});

/** Deletes an inactive build's files and manifest; refuses the active build. */
export const DELETE_BUILD_FILES = defineJobSpec({
  name: 'delete-build-files',
  queue: 'game-processing',
  payload: BuildPayloadSchema,
  attempts: 5,
  backoff: { type: 'exponential', delayMs: MINUTE_MS },
  timeoutMs: 30 * MINUTE_MS,
  jobId: (payload) => stableJobId('delete-build-files', payload.buildId),
});

/** A game has at most this many builds to name in `delete-game-files` (far more than any game keeps). */
export const MAX_BUILDS_PER_DELETED_GAME = 10_000;

/**
 * Deletes every stored file of a game deleted forever (P2-BE-29): the game's folder in the games bucket
 * and the manifest of each build. The row is gone when it runs, so the payload names the game key and the
 * build ids it needs. It waits while the game still exists (decision BE-0012).
 */
export const DELETE_GAME_FILES = defineJobSpec({
  name: 'delete-game-files',
  queue: 'game-processing',
  payload: z.strictObject({
    gameId: IdSchema,
    gameKey: z.string().regex(GAME_KEY_PATTERN),
    buildIds: z.array(IdSchema).max(MAX_BUILDS_PER_DELETED_GAME),
  }),
  attempts: 8,
  backoff: { type: 'exponential', delayMs: MINUTE_MS },
  timeoutMs: 30 * MINUTE_MS,
  jobId: (payload) => stableJobId('delete-game-files', payload.gameId),
});

/** Checks an external game URL once a day at most: the date is part of the job id. */
export const CHECK_EXTERNAL_URL = defineJobSpec({
  name: 'check-external-url',
  queue: 'game-processing',
  payload: z.strictObject({ gameId: IdSchema, date: CalendarDateSchema }),
  attempts: 3,
  backoff: { type: 'exponential', delayMs: MINUTE_MS },
  timeoutMs: 2 * MINUTE_MS,
  jobId: (payload) => stableJobId('check-external-url', payload.gameId, payload.date),
});

/** After an emergency disable: purges the game's cached HTML from the CDN. */
export const DISABLE_GAME_ORIGIN = defineJobSpec({
  name: 'disable-game-origin',
  queue: 'game-processing',
  payload: GamePayloadSchema,
  attempts: 5,
  backoff: { type: 'exponential', delayMs: 10 * SECOND_MS },
  timeoutMs: 2 * MINUTE_MS,
  jobId: (payload) => stableJobId('disable-game-origin', payload.gameId),
});

/**
 * Scans one file of a developer submission in quarantine (P6-BE-06, decision 0028 section 5): a game ZIP
 * goes through the Phase 2 stages into a private preview build under `submissions/{submissionId}/…`; an
 * icon or screenshot is scanned and decoded. Then the API decides the submission's next status.
 */
export const SCAN_SUBMISSION_FILE = defineJobSpec({
  name: 'scan-submission-file',
  queue: 'game-processing',
  payload: z.strictObject({ fileId: IdSchema }),
  attempts: 5,
  backoff: { type: 'exponential', delayMs: 30 * SECOND_MS },
  timeoutMs: 60 * MINUTE_MS,
  jobId: (payload) => stableJobId('scan-submission-file', payload.fileId),
});
