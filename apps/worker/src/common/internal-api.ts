/**
 * The worker's calls to the API's `/internal/*` routes (decision BE-0010). Work that must follow the API's
 * own rules, such as publishing a scheduled game, page or post, checking an external game URL or deleting old builds, is
 * done by the API; the worker only starts it on time. Each call sends `API_INTERNAL_SECRET` and stops at its timeout or when the
 * job is stopped.
 */
import {
  ExternalRecheckResultSchema,
  INTERNAL_BUILD_SEO_REPORTS_PATH,
  INTERNAL_PUBLISH_SCHEDULED_PAGES_PATH,
  INTERNAL_PUBLISH_SCHEDULED_PATH,
  INTERNAL_PUBLISH_SCHEDULED_POSTS_PATH,
  INTERNAL_PURGE_BINNED_GAMES_PATH,
  INTERNAL_PURGE_INACTIVE_BUILDS_PATH,
  INTERNAL_QUEUE_EXTERNAL_CHECKS_PATH,
  INTERNAL_REFRESH_GAME_RANKINGS_PATH,
  INTERNAL_REQUEUE_STUCK_BUILDS_PATH,
  INTERNAL_REQUEUE_STUCK_SUBMISSION_SCANS_PATH,
  internalExternalCheckPath,
  internalSubmissionScanFinishedPath,
  PurgedBinnedGamesSchema,
  PurgedBuildsSchema,
  QueuedExternalChecksSchema,
  RefreshedGameRankingsSchema,
  RequeuedBuildsSchema,
  RequeuedSubmissionScansSchema,
  ScheduledContentPublishResultSchema,
  ScheduledPublishResultSchema,
  SeoReportsBuildResultSchema,
  SubmissionScanFinishedSchema,
  type ExternalRecheckResult,
  type PurgedBinnedGames,
  type PurgedBuilds,
  type QueuedExternalChecks,
  type RefreshedGameRankings,
  type RequeuedBuilds,
  type RequeuedSubmissionScans,
  type ScheduledContentPublishResult,
  type ScheduledPublishResult,
  type SeoReportsBuildResult,
  type SubmissionScanFinished,
} from '@zappyo/validation';
import type { z } from 'zod';

export interface InternalApi {
  /** Asks the API to publish the scheduled games whose time has come. */
  publishScheduled(signal: AbortSignal): Promise<ScheduledPublishResult>;
  /** Asks the API to publish the scheduled CMS pages whose time has come (P4-BE-09). */
  publishScheduledPages(signal: AbortSignal): Promise<ScheduledContentPublishResult>;
  /** Asks the API to publish the scheduled blog posts whose time has come (P4-BE-09). */
  publishScheduledPosts(signal: AbortSignal): Promise<ScheduledContentPublishResult>;
  /** Asks the API to queue a `check-external-url` job for each published external game. */
  queueExternalChecks(signal: AbortSignal): Promise<QueuedExternalChecks>;
  /** Asks the API to check one external game's URL again and save the result. */
  checkExternalUrl(gameId: string, signal: AbortSignal): Promise<ExternalRecheckResult>;
  /** Asks the API to delete the files of the inactive builds beyond the retention settings. */
  purgeInactiveBuilds(signal: AbortSignal): Promise<PurgedBuilds>;
  /** Asks the API to delete forever the games in the bin past their retention (P7-BE-12). */
  purgeBinnedGames(signal: AbortSignal): Promise<PurgedBinnedGames>;
  /** Asks the API to queue `process-build` again for builds left `QUEUED` without a job. */
  requeueStuckBuilds(signal: AbortSignal): Promise<RequeuedBuilds>;
  /** Asks the API to build the SEO reports again (P4-BE-05). */
  buildSeoReports(signal: AbortSignal): Promise<SeoReportsBuildResult>;
  /**
   * After a submission file's scan: asks the API to move the submission on when every file is scanned,
   * and to email staff (P6-BE-06).
   */
  submissionScanFinished(
    submissionId: string,
    signal: AbortSignal,
  ): Promise<SubmissionScanFinished>;
  /** Asks the API to queue lost submission scans again and finish the ones already done (P6-BE-06). */
  requeueStuckSubmissionScans(signal: AbortSignal): Promise<RequeuedSubmissionScans>;
  /**
   * After new scores, badges or play counts: asks the API to clear its cached game lists and homepage and to
   * refresh the website (P7-BE-06).
   */
  refreshGameRankings(signal: AbortSignal): Promise<RefreshedGameRankings>;
}

export interface InternalApiOptions {
  /** `API_INTERNAL_URL`, for example `http://localhost:4000`. */
  baseUrl: string;
  /** `API_INTERNAL_SECRET`. */
  secret: string;
  timeoutMs?: number;
}

/** The API could not be reached or did not answer as expected; the job is retried. */
export class InternalApiError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InternalApiError';
  }
}

const DEFAULT_TIMEOUT_MS = 60_000;

export function createInternalApi({
  baseUrl,
  secret,
  timeoutMs = DEFAULT_TIMEOUT_MS,
}: InternalApiOptions): InternalApi {
  /** POSTs to `path` and returns the `data` of the answer, checked with `schema`. */
  async function post<Schema extends z.ZodType>(
    path: string,
    schema: Schema,
    signal: AbortSignal,
  ): Promise<z.infer<Schema>> {
    const response = await fetch(new URL(path, baseUrl), {
      method: 'POST',
      headers: { 'x-internal-secret': secret },
      redirect: 'error',
      signal: AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]),
    });
    if (!response.ok) {
      throw new InternalApiError(`The API answered ${String(response.status)} to ${path}.`);
    }
    const body: unknown = await response.json();
    const data: unknown =
      typeof body === 'object' && body !== null ? Reflect.get(body, 'data') : undefined;
    const parsed = schema.safeParse(data);
    if (!parsed.success) {
      throw new InternalApiError(`The API's answer to ${path} has an unexpected shape.`);
    }
    return parsed.data;
  }

  return {
    publishScheduled: (signal) =>
      post(INTERNAL_PUBLISH_SCHEDULED_PATH, ScheduledPublishResultSchema, signal),
    publishScheduledPages: (signal) =>
      post(INTERNAL_PUBLISH_SCHEDULED_PAGES_PATH, ScheduledContentPublishResultSchema, signal),
    publishScheduledPosts: (signal) =>
      post(INTERNAL_PUBLISH_SCHEDULED_POSTS_PATH, ScheduledContentPublishResultSchema, signal),
    queueExternalChecks: (signal) =>
      post(INTERNAL_QUEUE_EXTERNAL_CHECKS_PATH, QueuedExternalChecksSchema, signal),
    checkExternalUrl: (gameId, signal) =>
      post(internalExternalCheckPath(gameId), ExternalRecheckResultSchema, signal),
    purgeInactiveBuilds: (signal) =>
      post(INTERNAL_PURGE_INACTIVE_BUILDS_PATH, PurgedBuildsSchema, signal),
    purgeBinnedGames: (signal) =>
      post(INTERNAL_PURGE_BINNED_GAMES_PATH, PurgedBinnedGamesSchema, signal),
    requeueStuckBuilds: (signal) =>
      post(INTERNAL_REQUEUE_STUCK_BUILDS_PATH, RequeuedBuildsSchema, signal),
    buildSeoReports: (signal) =>
      post(INTERNAL_BUILD_SEO_REPORTS_PATH, SeoReportsBuildResultSchema, signal),
    submissionScanFinished: (submissionId, signal) =>
      post(internalSubmissionScanFinishedPath(submissionId), SubmissionScanFinishedSchema, signal),
    requeueStuckSubmissionScans: (signal) =>
      post(INTERNAL_REQUEUE_STUCK_SUBMISSION_SCANS_PATH, RequeuedSubmissionScansSchema, signal),
    refreshGameRankings: (signal) =>
      post(INTERNAL_REFRESH_GAME_RANKINGS_PATH, RefreshedGameRankingsSchema, signal),
  };
}
