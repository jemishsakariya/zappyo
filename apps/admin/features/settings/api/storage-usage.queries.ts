import type { StorageUsage } from '@zappyo/validation';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { getStorageUsage } from './storage-usage.api';

/** Cache keys of the storage page. */
export const storageUsageKeys = {
  all: ['storage-usage'] as const,
};

/** The last storage measurement. It changes once a day, so it is kept for five minutes. */
export function useStorageUsage(): UseQueryResult<StorageUsage> {
  return useQuery({
    queryKey: storageUsageKeys.all,
    queryFn: ({ signal }) => getStorageUsage(signal),
    staleTime: 5 * 60_000,
  });
}
