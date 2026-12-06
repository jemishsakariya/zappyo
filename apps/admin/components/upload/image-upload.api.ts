import {
  AdminMediaAssetDetailSchema,
  UploadLimitsSchema,
  type AdminMediaAssetDetail,
  type MediaUploadMimeType,
  type UploadLimits,
} from '@zappyo/validation';

import { apiClient } from '@/services/api-client';
import { uploadFile, waitFor, type UploadProgress } from '@/services/upload-client';

/*
 * Plain calls for the image upload widget (kyp/backend/api-design.md, uploads and media). No React here:
 * the hooks that cache them are in image-upload.queries.ts.
 */

function mediaPath(mediaAssetId: string): string {
  return `/media/${encodeURIComponent(mediaAssetId)}`;
}

/** `GET /upload-limits`: the sizes an upload may have, from the `uploads` settings. */
export function getUploadLimits(signal?: AbortSignal): Promise<UploadLimits> {
  return apiClient.get(
    '/upload-limits',
    UploadLimitsSchema,
    signal === undefined ? {} : { signal },
  );
}

/** `GET /media/:mediaAssetId`: one file with its status, size and alt text. */
export function getMediaAsset(
  mediaAssetId: string,
  signal?: AbortSignal,
): Promise<AdminMediaAssetDetail> {
  return apiClient.get(
    mediaPath(mediaAssetId),
    AdminMediaAssetDetailSchema,
    signal === undefined ? {} : { signal },
  );
}

/** `PATCH /media/:mediaAssetId` with the alt text and the `updatedAt` the widget loaded. */
export function saveMediaAltText(
  mediaAssetId: string,
  body: { altText: string; updatedAt: string },
): Promise<AdminMediaAssetDetail> {
  return apiClient.send('PATCH', mediaPath(mediaAssetId), AdminMediaAssetDetailSchema, { body });
}

/** `DELETE /media/:mediaAssetId`: refused by the API while anything uses the file. */
export function deleteMediaAsset(mediaAssetId: string): Promise<void> {
  return apiClient.sendWithoutData('DELETE', mediaPath(mediaAssetId));
}

/** Uploads one image through a `MEDIA` upload session; resolves with the new asset's id. */
export async function uploadImage({
  file,
  mimeType,
  signal,
  onProgress,
}: {
  file: File;
  mimeType: MediaUploadMimeType;
  signal: AbortSignal;
  onProgress: (progress: UploadProgress) => void;
}): Promise<string> {
  const completed = await uploadFile({
    api: apiClient,
    file,
    session: {
      purpose: 'MEDIA',
      kind: 'SINGLE_FILE',
      fileName: file.name,
      mimeType,
      sizeBytes: file.size,
    },
    signal,
    onProgress,
  });
  if (completed.mediaAssetId === null) {
    throw new Error('The API answered a media upload without a media asset.');
  }
  return completed.mediaAssetId;
}

/** How often, and for how long, the widget asks whether the worker has processed the image. */
export const PROCESSING_POLL_MS = 1_000;
export const PROCESSING_TIMEOUT_MS = 120_000;

/** The worker had not finished the image within `PROCESSING_TIMEOUT_MS`. */
export class StillProcessingError extends Error {
  constructor() {
    super(
      'The image is taking longer than usual to process. It will appear in the media library when it is ready.',
    );
    this.name = 'StillProcessingError';
  }
}

/**
 * Asks for the asset until the worker has made its variants (`READY`) or given up (`FAILED`), and returns
 * it. Gives up itself after `timeoutMs`.
 */
export async function waitUntilProcessed(
  mediaAssetId: string,
  signal: AbortSignal,
  {
    pollMs = PROCESSING_POLL_MS,
    timeoutMs = PROCESSING_TIMEOUT_MS,
    wait = waitFor,
  }: {
    pollMs?: number;
    timeoutMs?: number;
    wait?: (milliseconds: number, signal: AbortSignal) => Promise<void>;
  } = {},
): Promise<AdminMediaAssetDetail> {
  for (let waited = 0; ; waited += pollMs) {
    const asset = await getMediaAsset(mediaAssetId, signal);
    if (asset.status !== 'PROCESSING') {
      return asset;
    }
    if (waited >= timeoutMs) {
      throw new StillProcessingError();
    }
    await wait(pollMs, signal);
  }
}
