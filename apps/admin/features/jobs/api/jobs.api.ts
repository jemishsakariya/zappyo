import {
  FailedBuildSchema,
  SystemJobSchema,
  SystemQueuesSchema,
  type FailedBuild,
  type ListFailedBuildsQuery,
  type ListSystemJobsQuery,
  type SystemJob,
  type SystemQueues,
} from '@zappyo/validation';

import { apiClient, type ListResult } from '@/services/api-client';

/*
 * Plain calls to the System routes for jobs (kyp/backend/api-design.md, system; P7-BE-08). All read only
 * and all need `games.view`. A job never comes with its payload: a `send-email` payload holds one-time
 * links. Retrying a failed build is the build's own route, in features/game-builds.
 */

/** `GET /system/queues`: every queue's job counts, in queue order. */
export function getQueues(signal?: AbortSignal): Promise<SystemQueues> {
  return apiClient.get('/system/queues', SystemQueuesSchema, {
    ...(signal === undefined ? {} : { signal }),
  });
}

/** `GET /system/jobs`: a page of jobs, newest first, by queue and state. */
export function listJobs(
  params: ListSystemJobsQuery,
  signal?: AbortSignal,
): Promise<ListResult<SystemJob>> {
  return apiClient.list('/system/jobs', SystemJobSchema, {
    query: params,
    ...(signal === undefined ? {} : { signal }),
  });
}

/** `GET /system/failed-builds`: builds that failed or were rejected, newest first, with their reason. */
export function listFailedBuilds(
  params: ListFailedBuildsQuery,
  signal?: AbortSignal,
): Promise<ListResult<FailedBuild>> {
  return apiClient.list('/system/failed-builds', FailedBuildSchema, {
    query: params,
    ...(signal === undefined ? {} : { signal }),
  });
}
