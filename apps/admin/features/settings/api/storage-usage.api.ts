import { SystemStorageUsageSchema, type StorageUsage } from '@zappyo/validation';

import { apiClient } from '@/services/api-client';

/**
 * `GET /system/storage-usage` (`settings.manage`; P7-BE-08): the last daily `measure-storage-usage`
 * snapshot, or `NEVER_MEASURED` until that job has run once. Read only.
 */
export function getStorageUsage(signal?: AbortSignal): Promise<StorageUsage> {
  return apiClient.get('/system/storage-usage', SystemStorageUsageSchema, {
    ...(signal === undefined ? {} : { signal }),
  });
}
