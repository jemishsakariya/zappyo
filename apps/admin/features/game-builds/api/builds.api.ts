import {
  ActivateBuildResultSchema,
  AdminBuildSchema,
  AdminBuildSummarySchema,
  PreviewTokenSchema,
  type ActivateBuildResult,
  type AdminBuild,
  type AdminBuildSummary,
  type PaginationQuery,
  type PreviewToken,
  type UpdateBuildBody,
} from '@zappyo/validation';

import { apiClient, type ListResult } from '@/services/api-client';

/*
 * Plain calls to the build routes (kyp/backend/api-design.md, game-builds). No React here: the hooks that
 * cache them are in builds.queries.ts.
 */

function buildsPath(gameId: string): string {
  return `/games/${encodeURIComponent(gameId)}/builds`;
}

function buildPath(gameId: string, buildId: string): string {
  return `${buildsPath(gameId)}/${encodeURIComponent(buildId)}`;
}

/** `GET …/builds` (`games.view`): one page of the version history, newest first. */
export function listBuilds(
  gameId: string,
  params: PaginationQuery,
  signal?: AbortSignal,
): Promise<ListResult<AdminBuildSummary>> {
  return apiClient.list(buildsPath(gameId), AdminBuildSummarySchema, {
    query: params,
    ...(signal === undefined ? {} : { signal }),
  });
}

/** `GET …/builds/{buildId}` (`games.view`): one build with its detection, scan result and log. */
export function getBuild(
  gameId: string,
  buildId: string,
  signal?: AbortSignal,
): Promise<AdminBuild> {
  return apiClient.get(buildPath(gameId, buildId), AdminBuildSchema, {
    ...(signal === undefined ? {} : { signal }),
  });
}

/** `PATCH …/builds/{buildId}` (`builds.upload`): the entry point, the engine or the version note. */
export function updateBuild(
  gameId: string,
  buildId: string,
  body: UpdateBuildBody,
): Promise<AdminBuild> {
  return apiClient.send('PATCH', buildPath(gameId, buildId), AdminBuildSchema, { body });
}

/** `POST …/builds/{buildId}/retry` (`builds.upload`): a `FAILED` build is queued again. */
export function retryBuild(gameId: string, buildId: string): Promise<AdminBuild> {
  return apiClient.send('POST', `${buildPath(gameId, buildId)}/retry`, AdminBuildSchema, {});
}

/** `POST …/builds/{buildId}/cancel` (`builds.upload`): a queued build ends at once, a running one soon. */
export function cancelBuild(gameId: string, buildId: string): Promise<AdminBuild> {
  return apiClient.send('POST', `${buildPath(gameId, buildId)}/cancel`, AdminBuildSchema, {});
}

/**
 * `POST …/builds/{buildId}/preview-token` (`games.preview`): the build's private preview address, valid
 * for 15 minutes. `409` for a build that is not `READY` or whose files were deleted.
 */
export function createPreviewToken(gameId: string, buildId: string): Promise<PreviewToken> {
  return apiClient.send(
    'POST',
    `${buildPath(gameId, buildId)}/preview-token`,
    PreviewTokenSchema,
    {},
  );
}

/**
 * `POST …/builds/{buildId}/activate` (`builds.activate`): makes the build the live one, a newer version or a
 * rollback. Two activations at once run one after the other; `previousBuildId` names the build it replaced.
 * `409` for a build that is not `READY` or whose files were deleted.
 */
export function activateBuild(gameId: string, buildId: string): Promise<ActivateBuildResult> {
  return apiClient.send(
    'POST',
    `${buildPath(gameId, buildId)}/activate`,
    ActivateBuildResultSchema,
    {},
  );
}

/**
 * `DELETE …/builds/{buildId}` (`builds.delete`): removes an inactive build's files; the version stays in the
 * history. `409` for the live build and one on its way; `503` when the build is deleted but its files are
 * not queued for removal yet (deleting again queues them).
 */
export function deleteBuild(gameId: string, buildId: string): Promise<void> {
  return apiClient.sendWithoutData('DELETE', buildPath(gameId, buildId));
}
