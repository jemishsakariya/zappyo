import type { SaveSettingsBody } from '@zappyo/validation';
import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import { useCallback } from 'react';

import type { GamesSettingsGroup } from '../lib/games-settings';
import { getGamesSettings, saveGamesSettings } from './settings.api';

/** Cache keys of the settings groups (kyp/adminpanel/conventions.md section 1). */
export const settingsKeys = {
  all: ['settings'] as const,
  group: (group: 'games') => [...settingsKeys.all, group] as const,
};

/** The Games settings group. */
export function useGamesSettings(): UseQueryResult<GamesSettingsGroup> {
  return useQuery({
    queryKey: settingsKeys.group('games'),
    queryFn: ({ signal }) => getGamesSettings(signal),
  });
}

/** Reads the Games settings again, whatever the cache holds: to reload the latest after a stale save. */
export function useFetchLatestGamesSettings(): () => Promise<GamesSettingsGroup> {
  const queryClient = useQueryClient();
  return useCallback(
    () =>
      queryClient.fetchQuery({
        queryKey: settingsKeys.group('games'),
        queryFn: ({ signal }) => getGamesSettings(signal),
        staleTime: 0,
      }),
    [queryClient],
  );
}

/** Saves the Games settings and keeps the answer as the cached group. */
export function useSaveGamesSettings(): UseMutationResult<
  GamesSettingsGroup,
  Error,
  SaveSettingsBody
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body) => saveGamesSettings(body),
    onSuccess: (saved) => {
      queryClient.setQueryData(settingsKeys.group('games'), saved);
    },
  });
}
