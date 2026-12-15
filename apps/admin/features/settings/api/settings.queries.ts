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
import type { PlayerSettingsGroup, RegistrationSettingsGroup } from '../lib/player-settings';
import {
  getGamesSettings,
  getPlayerSettings,
  getRegistrationSettings,
  saveGamesSettings,
  savePlayerSettings,
  saveRegistrationSettings,
} from './settings.api';

/** Cache keys of the settings groups (kyp/adminpanel/conventions.md section 1). */
export const settingsKeys = {
  all: ['settings'] as const,
  group: (group: 'games' | 'registration' | 'player') => [...settingsKeys.all, group] as const,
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

/** A settings group's read, its read again after a stale save, and its save (P3-AD-10). */
type GroupCalls<Group> = {
  key: 'registration' | 'player';
  read: (signal?: AbortSignal) => Promise<Group>;
  save: (body: SaveSettingsBody) => Promise<Group>;
};

const REGISTRATION: GroupCalls<RegistrationSettingsGroup> = {
  key: 'registration',
  read: getRegistrationSettings,
  save: saveRegistrationSettings,
};

const PLAYER: GroupCalls<PlayerSettingsGroup> = {
  key: 'player',
  read: getPlayerSettings,
  save: savePlayerSettings,
};

function useGroup<Group>(calls: GroupCalls<Group>): UseQueryResult<Group> {
  return useQuery({
    queryKey: settingsKeys.group(calls.key),
    queryFn: ({ signal }) => calls.read(signal),
  });
}

function useFetchLatestGroup<Group>(calls: GroupCalls<Group>): () => Promise<Group> {
  const queryClient = useQueryClient();
  return useCallback(
    () =>
      queryClient.fetchQuery({
        queryKey: settingsKeys.group(calls.key),
        queryFn: ({ signal }) => calls.read(signal),
        staleTime: 0,
      }),
    [queryClient, calls],
  );
}

function useSaveGroup<Group>(
  calls: GroupCalls<Group>,
): UseMutationResult<Group, Error, SaveSettingsBody> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body) => calls.save(body),
    onSuccess: (saved) => {
      queryClient.setQueryData(settingsKeys.group(calls.key), saved);
    },
  });
}

export const useRegistrationSettings = (): UseQueryResult<RegistrationSettingsGroup> =>
  useGroup(REGISTRATION);
export const useFetchLatestRegistrationSettings = (): (() => Promise<RegistrationSettingsGroup>) =>
  useFetchLatestGroup(REGISTRATION);
export const useSaveRegistrationSettings = (): UseMutationResult<
  RegistrationSettingsGroup,
  Error,
  SaveSettingsBody
> => useSaveGroup(REGISTRATION);

export const usePlayerSettings = (): UseQueryResult<PlayerSettingsGroup> => useGroup(PLAYER);
export const useFetchLatestPlayerSettings = (): (() => Promise<PlayerSettingsGroup>) =>
  useFetchLatestGroup(PLAYER);
export const useSavePlayerSettings = (): UseMutationResult<
  PlayerSettingsGroup,
  Error,
  SaveSettingsBody
> => useSaveGroup(PLAYER);
