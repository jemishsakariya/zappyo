/** Jobs of the `game-processing` queue (kyp/backend/jobs-and-worker.md section 4). Payloads carry ids only. */
import { z } from 'zod';

import { CalendarDateSchema } from '../common/formats.js';
import { IdSchema } from '../common/ids.js';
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
