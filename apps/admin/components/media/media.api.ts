import {
  AdminMediaAssetDetailSchema,
  AdminMediaAssetSchema,
  type AdminMediaAsset,
  type AdminMediaAssetDetail,
  type ListMediaQuery,
  type UpdateMediaAssetBody,
} from '@zappyo/validation';

import { apiClient, type ListResult } from '@/services/api-client';

/*
 * Plain calls to the media library routes (kyp/backend/api-design.md, media). No React here: the hooks that
 * cache them are in media.queries.ts. Shared by the upload widget, the media library screen and the media
 * picker, so they live with the building blocks rather than in one feature.
 */

function signalOption(signal: AbortSignal | undefined): { signal?: AbortSignal } {
  return signal === undefined ? {} : { signal };
}

function mediaPath(mediaAssetId: string): string {
  return `/media/${encodeURIComponent(mediaAssetId)}`;
}

/** `GET /media`: a page of the library, searched and filtered. Any signed-in admin may read it (pickers). */
export function listMedia(
  params: ListMediaQuery,
  signal?: AbortSignal,
): Promise<ListResult<AdminMediaAsset>> {
  return apiClient.list('/media', AdminMediaAssetSchema, {
    query: params,
    ...signalOption(signal),
  });
}

/** `GET /media/:mediaAssetId`: one file with its variants and where it is used. Needs `media.manage`. */
export function getMediaAsset(
  mediaAssetId: string,
  signal?: AbortSignal,
): Promise<AdminMediaAssetDetail> {
  return apiClient.get(mediaPath(mediaAssetId), AdminMediaAssetDetailSchema, signalOption(signal));
}

/** `PATCH /media/:mediaAssetId`: alt text and title, with the `updatedAt` that was loaded. */
export function updateMediaAsset(
  mediaAssetId: string,
  body: UpdateMediaAssetBody,
): Promise<AdminMediaAssetDetail> {
  return apiClient.send('PATCH', mediaPath(mediaAssetId), AdminMediaAssetDetailSchema, { body });
}

/** `DELETE /media/:mediaAssetId`: refused (`MEDIA_IN_USE`) while anything uses the file. */
export function deleteMediaAsset(mediaAssetId: string): Promise<void> {
  return apiClient.sendWithoutData('DELETE', mediaPath(mediaAssetId));
}
