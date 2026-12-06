/**
 * `process-image` (kyp/backend/jobs-and-worker.md, media-processing queue): reads the stored original of a
 * media asset, checks it really is an accepted image, makes the WebP and AVIF variants without metadata,
 * stores them, and marks the asset `READY` with its size and variants, or `FAILED`.
 *
 * Running it again is harmless: an asset that is not `PROCESSING` any more is left alone, and the
 * variants are written under fixed keys, so a retry overwrites its own partial work.
 */
import { createHash } from 'node:crypto';
import type { Readable } from 'node:stream';

import { StorageError, storageKeys } from '@zappyo/storage';
import {
  isMediaUploadMimeType,
  MEDIA_ORIGINAL_EXTENSIONS,
  PROCESS_IMAGE,
  type MediaVariantRecord,
} from '@zappyo/validation';

import { defineJob } from '../common/define-job.js';
import { ImageRejectedError, processImage } from './image-variants.js';

const VARIANT_CACHE_CONTROL = 'public, max-age=31536000, immutable';

async function readAll(stream: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
  }
  return Buffer.concat(chunks);
}

export const processImageJob = defineJob(
  PROCESS_IMAGE,
  async ({ mediaAssetId }, { database, storage, logger, signal }) => {
    const asset = await database.mediaAsset.findUnique({
      where: { id: mediaAssetId },
      select: { id: true, status: true, mimeType: true, createdAt: true, deletedAt: true },
    });
    if (asset === null || asset.deletedAt !== null) {
      logger.info('the asset no longer exists; nothing to do');
      return;
    }
    if (asset.status !== 'PROCESSING') {
      logger.info({ status: asset.status }, 'the asset is already processed; nothing to do');
      return;
    }

    async function markFailed(reason: string, checksumSha256?: string): Promise<void> {
      await database.mediaAsset.updateMany({
        where: { id: mediaAssetId, status: 'PROCESSING' },
        data: { status: 'FAILED', ...(checksumSha256 === undefined ? {} : { checksumSha256 }) },
      });
      logger.warn({ reason }, 'image refused');
    }

    if (!isMediaUploadMimeType(asset.mimeType) || asset.mimeType.startsWith('video/')) {
      await markFailed(`Type ${asset.mimeType} is not processed as an image.`);
      return;
    }
    const originalKey = storageKeys.mediaVariant(
      asset.id,
      asset.createdAt,
      'original',
      MEDIA_ORIGINAL_EXTENSIONS[asset.mimeType],
    );
    let input: Buffer;
    try {
      input = await readAll(await storage.getObjectStream('media', originalKey));
    } catch (error) {
      if (error instanceof StorageError && error.code === 'NOT_FOUND') {
        await markFailed('The uploaded file is missing.');
        return;
      }
      throw error;
    }
    const checksumSha256 = createHash('sha256').update(input).digest('hex');

    let processed: Awaited<ReturnType<typeof processImage>>;
    try {
      processed = await processImage(input);
    } catch (error) {
      if (error instanceof ImageRejectedError) {
        await markFailed(error.message, checksumSha256);
        return;
      }
      throw error;
    }
    signal.throwIfAborted();

    const records: MediaVariantRecord[] = [];
    for (const variant of processed.variants) {
      const key = storageKeys.mediaVariant(asset.id, asset.createdAt, variant.name, variant.format);
      await storage.putObject('media', key, variant.body, {
        contentType: variant.contentType,
        cacheControl: VARIANT_CACHE_CONTROL,
        metadata: {
          'checksum-sha256': createHash('sha256').update(variant.body).digest('hex'),
        },
      });
      records.push({
        format: variant.format,
        width: variant.width,
        height: variant.height,
        sizeBytes: variant.body.length,
        key,
      });
    }

    await database.mediaAsset.updateMany({
      where: { id: mediaAssetId, status: 'PROCESSING' },
      data: {
        status: 'READY',
        width: processed.width,
        height: processed.height,
        variants: records,
        checksumSha256,
        ...(processed.isAnimated ? { kind: 'GIF' } : {}),
      },
    });
    logger.info({ variants: records.length }, 'image processed');
  },
);
