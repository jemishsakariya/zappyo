/** Jobs of the `media-processing` queue (kyp/backend/jobs-and-worker.md section 4). */
import { z } from 'zod';

import { IdSchema } from '../common/ids.js';
import { defineJobSpec, stableJobId } from './job-spec.js';

const SECOND_MS = 1_000;
const MINUTE_MS = 60 * SECOND_MS;

const MediaAssetPayloadSchema = z.strictObject({ mediaAssetId: IdSchema });

/** Checks the upload is a real image, strips metadata, makes WebP and AVIF variants, fills dimensions. */
export const PROCESS_IMAGE = defineJobSpec({
  name: 'process-image',
  queue: 'media-processing',
  payload: MediaAssetPayloadSchema,
  attempts: 4,
  backoff: { type: 'exponential', delayMs: 5 * SECOND_MS },
  timeoutMs: 5 * MINUTE_MS,
  jobId: (payload) => stableJobId('process-image', payload.mediaAssetId),
});

/** Deletes every file of a hard-deleted asset. */
export const DELETE_MEDIA_FILES = defineJobSpec({
  name: 'delete-media-files',
  queue: 'media-processing',
  payload: MediaAssetPayloadSchema,
  attempts: 5,
  backoff: { type: 'exponential', delayMs: MINUTE_MS },
  timeoutMs: 5 * MINUTE_MS,
  jobId: (payload) => stableJobId('delete-media-files', payload.mediaAssetId),
});
