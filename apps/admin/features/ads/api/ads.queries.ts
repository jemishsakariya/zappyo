import type {
  AdminAdCampaign,
  AdminAdPlacement,
  AdminAdProvider,
  AdminAdsSettings,
  AdminAdsTxt,
  AdminAdUnit,
  AdminConsentSettings,
  AdProviderCheck,
  AdReport,
  AdsOverview,
  AdsStatus,
  AdsSwitchBody,
  CreateAdCampaignBody,
  CreateAdPlacementBody,
  CreateAdUnitBody,
  ListAdCampaignsQuery,
  PaginationQuery,
  SaveAdsSettingsBody,
  SaveAdsTxtBody,
  SaveConsentSettingsBody,
  UpdateAdCampaignBody,
  UpdateAdPlacementBody,
  UpdateAdProviderBody,
  UpdateAdUnitBody,
} from '@zappyo/validation';
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import { useCallback } from 'react';

import type { ListResult } from '@/services/api-client';

import { pageOfAll } from '../lib/whole-list';

import {
  createAdCampaign,
  createAdPlacement,
  createAdUnit,
  deleteAdCampaign,
  deleteAdPlacement,
  deleteAdUnit,
  getAdReport,
  getAdsOverview,
  getAdsSettings,
  getAdsStatus,
  getAdsTxt,
  getConsentSettings,
  listActiveAdCampaigns,
  listAdCampaigns,
  listAdPlacements,
  listAdProviders,
  listAdUnits,
  saveAdsSettings,
  saveAdsTxt,
  saveConsentSettings,
  setAdsSwitch,
  testAdProviderConnection,
  updateAdCampaign,
  updateAdPlacement,
  updateAdProvider,
  updateAdUnit,
  type AdReportParams,
} from './ads.api';

/** Cache keys of the advertising screens and the top-bar chips (kyp/adminpanel/conventions.md section 1). */
export const adsKeys = {
  all: ['ads'] as const,
  overview: () => [...adsKeys.all, 'overview'] as const,
  status: () => [...adsKeys.all, 'status'] as const,
  settings: () => [...adsKeys.all, 'settings'] as const,
  consent: () => [...adsKeys.all, 'consent'] as const,
  adsTxt: () => [...adsKeys.all, 'ads-txt'] as const,
  providers: () => [...adsKeys.all, 'providers'] as const,
  placements: () => [...adsKeys.all, 'placements'] as const,
  units: () => [...adsKeys.all, 'units'] as const,
  campaigns: () => [...adsKeys.all, 'campaigns'] as const,
  campaignList: (params: ListAdCampaignsQuery) => [...adsKeys.campaigns(), 'list', params] as const,
  activeCampaigns: () => [...adsKeys.campaigns(), 'active'] as const,
  report: (params: AdReportParams) => [...adsKeys.all, 'report', params] as const,
};

/**
 * Every ad change is read again everywhere: the screens show each other's values (a placement names its
 * unit, the overview counts placements, the chips follow the switch and test mode), and only the queries
 * on screen are fetched again.
 */
function refreshAds(queryClient: QueryClient): Promise<void> {
  return queryClient.invalidateQueries({ queryKey: adsKeys.all });
}

// ── Overview, status and the switch ───────────────────────────────────────────────────────────────────

export function useAdsOverview(): UseQueryResult<AdsOverview> {
  return useQuery({
    queryKey: adsKeys.overview(),
    queryFn: ({ signal }) => getAdsOverview(signal),
  });
}

/**
 * The status of the top-bar chips. Read again when the window gets focus and after every ad change, never
 * on a timer: each request keeps the session alive, so polling would stop the idle sign-out.
 */
export function useAdsStatus(): UseQueryResult<AdsStatus> {
  return useQuery({
    queryKey: adsKeys.status(),
    queryFn: ({ signal }) => getAdsStatus(signal),
    staleTime: 30_000,
  });
}

/** Turns every ad off or back on. */
export function useSetAdsSwitch(): UseMutationResult<AdsStatus, Error, AdsSwitchBody> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body) => setAdsSwitch(body),
    onSuccess: async (status) => {
      queryClient.setQueryData(adsKeys.status(), status);
      await refreshAds(queryClient);
    },
  });
}

// ── Settings forms ────────────────────────────────────────────────────────────────────────────────────

/** Reads a group again past the cache, for a form's stale-update dialog. */
function useFetchLatest<Data>(
  keyOf: () => readonly unknown[],
  read: (signal: AbortSignal) => Promise<Data>,
): () => Promise<Data> {
  const queryClient = useQueryClient();
  return useCallback(
    () =>
      queryClient.fetchQuery({
        queryKey: keyOf(),
        queryFn: ({ signal }) => read(signal),
        staleTime: 0,
      }),
    [queryClient, keyOf, read],
  );
}

export function useAdsSettings(): UseQueryResult<AdminAdsSettings> {
  return useQuery({
    queryKey: adsKeys.settings(),
    queryFn: ({ signal }) => getAdsSettings(signal),
  });
}

export function useFetchLatestAdsSettings(): () => Promise<AdminAdsSettings> {
  return useFetchLatest(adsKeys.settings, getAdsSettings);
}

export function useSaveAdsSettings(): UseMutationResult<
  AdminAdsSettings,
  Error,
  SaveAdsSettingsBody
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body) => saveAdsSettings(body),
    onSuccess: async (saved) => {
      queryClient.setQueryData(adsKeys.settings(), saved);
      await refreshAds(queryClient);
    },
  });
}

export function useConsentSettings(): UseQueryResult<AdminConsentSettings> {
  return useQuery({
    queryKey: adsKeys.consent(),
    queryFn: ({ signal }) => getConsentSettings(signal),
  });
}

export function useFetchLatestConsentSettings(): () => Promise<AdminConsentSettings> {
  return useFetchLatest(adsKeys.consent, getConsentSettings);
}

export function useSaveConsentSettings(): UseMutationResult<
  AdminConsentSettings,
  Error,
  SaveConsentSettingsBody
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body) => saveConsentSettings(body),
    onSuccess: async (saved) => {
      queryClient.setQueryData(adsKeys.consent(), saved);
      await refreshAds(queryClient);
    },
  });
}

export function useAdsTxt(): UseQueryResult<AdminAdsTxt> {
  return useQuery({ queryKey: adsKeys.adsTxt(), queryFn: ({ signal }) => getAdsTxt(signal) });
}

export function useFetchLatestAdsTxt(): () => Promise<AdminAdsTxt> {
  return useFetchLatest(adsKeys.adsTxt, getAdsTxt);
}

export function useSaveAdsTxt(): UseMutationResult<AdminAdsTxt, Error, SaveAdsTxtBody> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body) => saveAdsTxt(body),
    onSuccess: (saved) => {
      queryClient.setQueryData(adsKeys.adsTxt(), saved);
    },
  });
}

// ── Providers ─────────────────────────────────────────────────────────────────────────────────────────

export function useAdProviders(): UseQueryResult<AdminAdProvider[]> {
  return useQuery({
    queryKey: adsKeys.providers(),
    queryFn: ({ signal }) => listAdProviders(signal),
  });
}

export function useFetchLatestAdProviders(): () => Promise<AdminAdProvider[]> {
  return useFetchLatest(adsKeys.providers, listAdProviders);
}

/**
 * Saves a provider. Not a mutation hook on purpose: a mutation keeps what it sent in the query cache, and
 * the body may hold a secret, which must never be kept in the browser (kyp/adminpanel/security.md
 * section 10). The answer says only whether each secret is set.
 */
export function useSaveAdProvider(): (
  providerId: string,
  body: UpdateAdProviderBody,
) => Promise<AdminAdProvider> {
  const queryClient = useQueryClient();
  return useCallback(
    async (providerId: string, body: UpdateAdProviderBody) => {
      const saved = await updateAdProvider(providerId, body);
      queryClient.setQueryData<AdminAdProvider[]>(adsKeys.providers(), (providers) =>
        providers?.map((provider) => (provider.id === saved.id ? saved : provider)),
      );
      await refreshAds(queryClient);
      return saved;
    },
    [queryClient],
  );
}

/** Checks a provider's configuration; the providers are read again with the result. */
export function useTestAdProviderConnection(): UseMutationResult<AdProviderCheck, Error, string> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (providerId) => testAdProviderConnection(providerId),
    onSuccess: () => refreshAds(queryClient),
  });
}

// ── Placements, units and campaigns ───────────────────────────────────────────────────────────────────

export function useAdPlacements(): UseQueryResult<AdminAdPlacement[]> {
  return useQuery({
    queryKey: adsKeys.placements(),
    queryFn: ({ signal }) => listAdPlacements(signal),
  });
}

/** One page of the placements, for the table (the API sends them all). */
export function useAdPlacementsPage(
  params: PaginationQuery,
): UseQueryResult<ListResult<AdminAdPlacement>> {
  return useQuery({
    queryKey: adsKeys.placements(),
    queryFn: ({ signal }) => listAdPlacements(signal),
    select: (items) => pageOfAll(items, params),
  });
}

export function useCreateAdPlacement(): UseMutationResult<
  AdminAdPlacement,
  Error,
  CreateAdPlacementBody
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body) => createAdPlacement(body),
    onSuccess: () => refreshAds(queryClient),
  });
}

export function useUpdateAdPlacement(): UseMutationResult<
  AdminAdPlacement,
  Error,
  { placementId: string; body: UpdateAdPlacementBody }
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ placementId, body }) => updateAdPlacement(placementId, body),
    onSuccess: () => refreshAds(queryClient),
  });
}

export function useDeleteAdPlacement(): UseMutationResult<void, Error, string> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (placementId) => deleteAdPlacement(placementId),
    onSuccess: () => refreshAds(queryClient),
  });
}

export function useAdUnits(): UseQueryResult<AdminAdUnit[]> {
  return useQuery({ queryKey: adsKeys.units(), queryFn: ({ signal }) => listAdUnits(signal) });
}

/** One page of the ad units, for the table. */
export function useAdUnitsPage(params: PaginationQuery): UseQueryResult<ListResult<AdminAdUnit>> {
  return useQuery({
    queryKey: adsKeys.units(),
    queryFn: ({ signal }) => listAdUnits(signal),
    select: (items) => pageOfAll(items, params),
  });
}

export function useCreateAdUnit(): UseMutationResult<AdminAdUnit, Error, CreateAdUnitBody> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body) => createAdUnit(body),
    onSuccess: () => refreshAds(queryClient),
  });
}

export function useUpdateAdUnit(): UseMutationResult<
  AdminAdUnit,
  Error,
  { unitId: string; body: UpdateAdUnitBody }
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ unitId, body }) => updateAdUnit(unitId, body),
    onSuccess: () => refreshAds(queryClient),
  });
}

export function useDeleteAdUnit(): UseMutationResult<void, Error, string> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (unitId) => deleteAdUnit(unitId),
    onSuccess: () => refreshAds(queryClient),
  });
}

/** One page of the campaigns, for the table; the previous page stays on screen while the next loads. */
export function useAdCampaignsPage(
  params: ListAdCampaignsQuery,
): UseQueryResult<ListResult<AdminAdCampaign>> {
  return useQuery({
    queryKey: adsKeys.campaignList(params),
    queryFn: ({ signal }) => listAdCampaigns(params, signal),
    placeholderData: keepPreviousData,
  });
}

/** The running and scheduled campaigns, for the overlap warnings of the campaign dialog. */
export function useActiveAdCampaigns(): UseQueryResult<AdminAdCampaign[]> {
  return useQuery({
    queryKey: adsKeys.activeCampaigns(),
    queryFn: ({ signal }) => listActiveAdCampaigns(signal),
  });
}

export function useCreateAdCampaign(): UseMutationResult<
  AdminAdCampaign,
  Error,
  CreateAdCampaignBody
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body) => createAdCampaign(body),
    onSuccess: () => refreshAds(queryClient),
  });
}

export function useUpdateAdCampaign(): UseMutationResult<
  AdminAdCampaign,
  Error,
  { campaignId: string; body: UpdateAdCampaignBody }
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ campaignId, body }) => updateAdCampaign(campaignId, body),
    onSuccess: () => refreshAds(queryClient),
  });
}

export function useDeleteAdCampaign(): UseMutationResult<void, Error, string> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (campaignId) => deleteAdCampaign(campaignId),
    onSuccess: () => refreshAds(queryClient),
  });
}

// ── Reports ───────────────────────────────────────────────────────────────────────────────────────────

export function useAdReport(params: AdReportParams): UseQueryResult<AdReport> {
  return useQuery({
    queryKey: adsKeys.report(params),
    queryFn: ({ signal }) => getAdReport(params, signal),
  });
}
