import type {
  AdminBrandingSettings,
  SaveAdminBrandingSettingsBody,
  SaveSettingsBody,
  SendTestEmailBody,
} from '@zappyo/validation';
import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import { useCallback } from 'react';

import type { AnalyticsSettingsGroup } from '../lib/analytics-settings';
import type { ContactSettingsGroup } from '../lib/contact-settings';
import type { EmailSettingsGroup } from '../lib/email-settings';
import type { FeaturesSettingsGroup } from '../lib/feature-flags';
import type { GamesSettingsGroup } from '../lib/games-settings';
import type { GeneralSettingsGroup } from '../lib/general-settings';
import type { MaintenanceSettingsGroup } from '../lib/maintenance-settings';
import type { PlayerSettingsGroup, RegistrationSettingsGroup } from '../lib/player-settings';
import type { SubmissionsSettingsGroup } from '../lib/submission-settings';
import type { UploadsSettingsGroup } from '../lib/uploads-settings';
import { publicSettingsKeys } from './public-settings.queries';
import {
  getAnalyticsSettings,
  getBrandingSettings,
  getContactSettings,
  getFeaturesSettings,
  getGeneralSettings,
  getMaintenanceSettings,
  getUploadsSettings,
  saveAnalyticsSettings,
  saveBrandingSettings,
  saveFeaturesSettings,
  saveGeneralSettings,
  saveMaintenanceSettings,
  saveUploadsSettings,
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
type CachedGroup =
  | 'general'
  | 'branding'
  | 'maintenance'
  | 'uploads'
  | 'games'
  | 'registration'
  | 'player'
  | 'submissions'
  | 'email'
  | 'contact'
  | 'analytics'
  | 'features';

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
type GroupCalls<Group, Body = SaveSettingsBody> = {
  key: Exclude<CachedGroup, 'games'>;
  read: (signal?: AbortSignal) => Promise<Group>;
  save: (body: Body) => Promise<Group>;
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

function useGroup<Group, Body>(calls: GroupCalls<Group, Body>): UseQueryResult<Group> {
  return useQuery({
    queryKey: settingsKeys.group(calls.key),
    queryFn: ({ signal }) => calls.read(signal),
  });
}

function useFetchLatestGroup<Group, Body>(calls: GroupCalls<Group, Body>): () => Promise<Group> {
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

function useSaveGroup<Group, Body>(
  calls: GroupCalls<Group, Body>,
): UseMutationResult<Group, Error, Body> {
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

const GENERAL: GroupCalls<GeneralSettingsGroup> = {
  key: 'general',
  read: getGeneralSettings,
  save: saveGeneralSettings,
};

const BRANDING: GroupCalls<AdminBrandingSettings, SaveAdminBrandingSettingsBody> = {
  key: 'branding',
  read: getBrandingSettings,
  save: saveBrandingSettings,
};

const MAINTENANCE: GroupCalls<MaintenanceSettingsGroup> = {
  key: 'maintenance',
  read: getMaintenanceSettings,
  save: saveMaintenanceSettings,
};

const UPLOADS: GroupCalls<UploadsSettingsGroup> = {
  key: 'uploads',
  read: getUploadsSettings,
  save: saveUploadsSettings,
};

const ANALYTICS: GroupCalls<AnalyticsSettingsGroup> = {
  key: 'analytics',
  read: getAnalyticsSettings,
  save: saveAnalyticsSettings,
};

const FEATURES: GroupCalls<FeaturesSettingsGroup> = {
  key: 'features',
  read: getFeaturesSettings,
  save: saveFeaturesSettings,
};

export const useGeneralSettings = (): UseQueryResult<GeneralSettingsGroup> => useGroup(GENERAL);
export const useFetchLatestGeneralSettings = (): (() => Promise<GeneralSettingsGroup>) =>
  useFetchLatestGroup(GENERAL);
export const useSaveGeneralSettings = (): UseMutationResult<
  GeneralSettingsGroup,
  Error,
  SaveSettingsBody
> => useSaveGroup(GENERAL);

export const useBrandingSettings = (): UseQueryResult<AdminBrandingSettings> => useGroup(BRANDING);
export const useFetchLatestBrandingSettings = (): (() => Promise<AdminBrandingSettings>) =>
  useFetchLatestGroup(BRANDING);
export const useSaveBrandingSettings = (): UseMutationResult<
  AdminBrandingSettings,
  Error,
  SaveAdminBrandingSettingsBody
> => useSaveGroup(BRANDING);

export const useMaintenanceSettings = (): UseQueryResult<MaintenanceSettingsGroup> =>
  useGroup(MAINTENANCE);
export const useFetchLatestMaintenanceSettings = (): (() => Promise<MaintenanceSettingsGroup>) =>
  useFetchLatestGroup(MAINTENANCE);

/** Saves maintenance mode; the top-bar chip reads the public settings again. */
export function useSaveMaintenanceSettings(): UseMutationResult<
  MaintenanceSettingsGroup,
  Error,
  SaveSettingsBody
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body) => MAINTENANCE.save(body),
    onSuccess: async (saved) => {
      queryClient.setQueryData(settingsKeys.group('maintenance'), saved);
      await queryClient.invalidateQueries({ queryKey: publicSettingsKeys.all });
    },
  });
}

export const useUploadsSettings = (): UseQueryResult<UploadsSettingsGroup> => useGroup(UPLOADS);
export const useFetchLatestUploadsSettings = (): (() => Promise<UploadsSettingsGroup>) =>
  useFetchLatestGroup(UPLOADS);
export const useSaveUploadsSettings = (): UseMutationResult<
  UploadsSettingsGroup,
  Error,
  SaveSettingsBody
> => useSaveGroup(UPLOADS);

export const useAnalyticsSettings = (): UseQueryResult<AnalyticsSettingsGroup> =>
  useGroup(ANALYTICS);
export const useFetchLatestAnalyticsSettings = (): (() => Promise<AnalyticsSettingsGroup>) =>
  useFetchLatestGroup(ANALYTICS);
export const useSaveAnalyticsSettings = (): UseMutationResult<
  AnalyticsSettingsGroup,
  Error,
  SaveSettingsBody
> => useSaveGroup(ANALYTICS);

export const useFeaturesSettings = (): UseQueryResult<FeaturesSettingsGroup> => useGroup(FEATURES);
export const useFetchLatestFeaturesSettings = (): (() => Promise<FeaturesSettingsGroup>) =>
  useFetchLatestGroup(FEATURES);
export const useSaveFeaturesSettings = (): UseMutationResult<
  FeaturesSettingsGroup,
  Error,
  SaveSettingsBody
> => useSaveGroup(FEATURES);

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
