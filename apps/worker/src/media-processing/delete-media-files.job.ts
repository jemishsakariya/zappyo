/**
 * `delete-media-files` (kyp/backend/jobs-and-worker.md, media-processing queue): deletes every file of a
 * media asset the admin deleted, then its row. The API refuses to delete an asset that is in use; this job
 * checks again and stops, keeping everything, if something started using it in the meantime.
 */
import { DELETE_MEDIA_FILES } from '@zappyo/validation';

import { defineJob } from '../common/define-job.js';

export const deleteMediaFilesJob = defineJob(
  DELETE_MEDIA_FILES,
  async ({ mediaAssetId }, { database, storage, logger }) => {
    const asset = await database.mediaAsset.findUnique({
      where: { id: mediaAssetId },
      select: {
        id: true,
        storagePrefix: true,
        deletedAt: true,
        _count: { select: { gameMedia: true, categoryIcons: true, categoryBanners: true } },
      },
    });
    if (asset === null) {
      logger.info('the asset is already gone; nothing to do');
      return;
    }
    if (asset.deletedAt === null) {
      logger.warn('the asset is not deleted; its files are kept');
      return;
    }
    const uses = asset._count.gameMedia + asset._count.categoryIcons + asset._count.categoryBanners;
    if (uses > 0) {
      logger.error({ uses }, 'the deleted asset is in use; its files are kept');
      return;
    }
    const files = await storage.deletePrefix('media', asset.storagePrefix);
    await database.mediaAsset.delete({ where: { id: asset.id } });
    logger.info({ files }, 'media files deleted');
  },
);
