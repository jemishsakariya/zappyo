import type { PublicSettings } from '@zappyo/validation';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { getPublicSettings } from './public-settings.api';

/** Cache keys of the public settings, read again after a maintenance save. */
export const publicSettingsKeys = {
  all: ['public-settings'] as const,
};

/** The public settings; read again after 30 seconds when the window comes back into focus. */
export function usePublicSettings(): UseQueryResult<PublicSettings> {
  return useQuery({
    queryKey: publicSettingsKeys.all,
    queryFn: ({ signal }) => getPublicSettings(signal),
    staleTime: 30_000,
  });
}
