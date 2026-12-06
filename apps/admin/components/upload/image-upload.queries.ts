import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { UploadLimits } from '@zappyo/validation';

import { getUploadLimits } from './image-upload.api';

/** Cache key of the upload limits (kyp/adminpanel/conventions.md section 1). */
export const uploadLimitsKey = ['upload-limits'] as const;

/** The limits change only when someone edits the `uploads` settings, so they are kept for five minutes. */
const LIMITS_FRESH_MS = 5 * 60_000;

export function useUploadLimits(): UseQueryResult<UploadLimits> {
  return useQuery({
    queryKey: uploadLimitsKey,
    queryFn: ({ signal }) => getUploadLimits(signal),
    staleTime: LIMITS_FRESH_MS,
  });
}
