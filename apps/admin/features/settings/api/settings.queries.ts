import type { SaveSettingsBody, SendTestEmailBody } from '@zappyo/validation';
import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import { useCallback } from 'react';

import type { ContactSettingsGroup } from '../lib/contact-settings';
import type { EmailSettingsGroup } from '../lib/email-settings';
import type { GamesSettingsGroup } from '../lib/games-settings';
import type { PlayerSettingsGroup, RegistrationSettingsGroup } from '../lib/player-settings';
import type { SubmissionsSettingsGroup } from '../lib/submission-settings';
import {
  getContactSettings,
  getDeveloperTermsPage,
  getEmailSettings,
  getGamesSettings,
  getPlayerSettings,
  getRegistrationSettings,
  getSubmissionsSettings,
  saveContactSettings,
  saveEmailSettings,
  saveGamesSettings,
  savePlayerSettings,
  saveRegistrationSettings,
  saveSubmissionsSettings,
  sendTestEmail,
  type DeveloperTermsPage,
} from './settings.api';

/** The settings groups the panel caches, by their API name. */
type CachedGroup = 'games' | 'registration' | 'player' | 'submissions' | 'email' | 'contact';

/** Cache keys of the settings groups (kyp/adminpanel/conventions.md section 1). */
export const settingsKeys = {
  all: ['settings'] as const,
  group: (group: CachedGroup) => [...settingsKeys.all, group] as const,
  developerTerms: () => [...settingsKeys.all, 'developer-terms-page'] as const,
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
  key: Exclude<CachedGroup, 'games'>;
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

const SUBMISSIONS: GroupCalls<SubmissionsSettingsGroup> = {
  key: 'submissions',
  read: getSubmissionsSettings,
  save: saveSubmissionsSettings,
};

const EMAIL: GroupCalls<EmailSettingsGroup> = {
  key: 'email',
  read: getEmailSettings,
  save: saveEmailSettings,
};

const CONTACT: GroupCalls<ContactSettingsGroup> = {
  key: 'contact',
  read: getContactSettings,
  save: saveContactSettings,
};

export const useSubmissionsSettings = (): UseQueryResult<SubmissionsSettingsGroup> =>
  useGroup(SUBMISSIONS);
export const useFetchLatestSubmissionsSettings = (): (() => Promise<SubmissionsSettingsGroup>) =>
  useFetchLatestGroup(SUBMISSIONS);
export const useSaveSubmissionsSettings = (): UseMutationResult<
  SubmissionsSettingsGroup,
  Error,
  SaveSettingsBody
> => useSaveGroup(SUBMISSIONS);

export const useEmailSettings = (): UseQueryResult<EmailSettingsGroup> => useGroup(EMAIL);
export const useFetchLatestEmailSettings = (): (() => Promise<EmailSettingsGroup>) =>
  useFetchLatestGroup(EMAIL);
export const useSaveEmailSettings = (): UseMutationResult<
  EmailSettingsGroup,
  Error,
  SaveSettingsBody
> => useSaveGroup(EMAIL);

export const useContactSettings = (): UseQueryResult<ContactSettingsGroup> => useGroup(CONTACT);
export const useFetchLatestContactSettings = (): (() => Promise<ContactSettingsGroup>) =>
  useFetchLatestGroup(CONTACT);
export const useSaveContactSettings = (): UseMutationResult<
  ContactSettingsGroup,
  Error,
  SaveSettingsBody
> => useSaveGroup(CONTACT);

/** Queues a test email from the saved email settings. */
export function useSendTestEmail(): UseMutationResult<void, Error, SendTestEmailBody> {
  return useMutation({ mutationFn: (body) => sendTestEmail(body) });
}

/** The developer terms page's state, for an admin who manages pages (`enabled`). */
export function useDeveloperTermsPage(enabled: boolean): UseQueryResult<DeveloperTermsPage | null> {
  return useQuery({
    queryKey: settingsKeys.developerTerms(),
    queryFn: ({ signal }) => getDeveloperTermsPage(signal),
    enabled,
  });
}
