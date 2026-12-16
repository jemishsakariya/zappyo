import {
  AdminAdCampaignSchema,
  PAGE_SIZE_MAX,
  AdminAdPlacementSchema,
  AdminAdProviderSchema,
  AdminAdsSettingsSchema,
  AdminAdsTxtSchema,
  AdminAdUnitSchema,
  AdminConsentSettingsSchema,
  AdProviderCheckSchema,
  AdReportSchema,
  AdsOverviewSchema,
  AdsStatusSchema,
  type AdminAdCampaign,
  type AdminAdPlacement,
  type AdminAdProvider,
  type AdminAdsSettings,
  type AdminAdsTxt,
  type AdminAdUnit,
  type AdminConsentSettings,
  type AdProviderCheck,
  type AdReport,
  type AdReportBreakdown,
  type AdsOverview,
  type AdsStatus,
  type AdsSwitchBody,
  type CreateAdCampaignBody,
  type ListAdCampaignsQuery,
  type CreateAdPlacementBody,
  type CreateAdUnitBody,
  type SaveAdsSettingsBody,
  type SaveAdsTxtBody,
  type SaveConsentSettingsBody,
  type UpdateAdCampaignBody,
  type UpdateAdPlacementBody,
  type UpdateAdProviderBody,
  type UpdateAdUnitBody,
} from '@zappyo/validation';
import { z } from 'zod';

import { apiClient, type ListResult } from '@/services/api-client';

/*
 * Plain calls to the advertising routes (kyp/backend/api-design.md, advertisements). No React here: the
 * hooks that cache them are in ads.queries.ts. Reading needs `ads.view`, changing `ads.manage`; the status
 * of the top-bar chips is open to every signed-in admin. The panel never loads an ad provider's script:
 * these routes speak typed values only (kyp/adminpanel/security.md section 9).
 */

function withSignal(signal: AbortSignal | undefined): { signal?: AbortSignal } {
  return signal === undefined ? {} : { signal };
}

function idPath(collection: string, id: string): string {
  return `/ads/${collection}/${encodeURIComponent(id)}`;
}

// ── Overview, status and the emergency switch ─────────────────────────────────────────────────────────

/** `GET /ads/overview`: the providers, test mode, consent tool and counts of the overview screen. */
export function getAdsOverview(signal?: AbortSignal): Promise<AdsOverview> {
  return apiClient.get('/ads/overview', AdsOverviewSchema, withSignal(signal));
}

/** `GET /ads/status`: whether ads are off and test mode is on, for every admin's top bar. */
export function getAdsStatus(signal?: AbortSignal): Promise<AdsStatus> {
  return apiClient.get('/ads/status', AdsStatusSchema, withSignal(signal));
}

/** `PUT /ads/switch`: turns every ad off or back on, with the reason (audited). */
export function setAdsSwitch(body: AdsSwitchBody): Promise<AdsStatus> {
  return apiClient.send('PUT', '/ads/switch', AdsStatusSchema, { body });
}

// ── Rules, consent and ads.txt ────────────────────────────────────────────────────────────────────────

/** `GET /ads/settings`: the frequency limits, the pre-game and mid-game switches and test mode. */
export function getAdsSettings(signal?: AbortSignal): Promise<AdminAdsSettings> {
  return apiClient.get('/ads/settings', AdminAdsSettingsSchema, withSignal(signal));
}

/** `PUT /ads/settings`: from the `updatedAt` the form loaded (`409 STALE_UPDATE`). */
export function saveAdsSettings(body: SaveAdsSettingsBody): Promise<AdminAdsSettings> {
  return apiClient.send('PUT', '/ads/settings', AdminAdsSettingsSchema, { body });
}

/** `GET /ads/consent`: the consent group. */
export function getConsentSettings(signal?: AbortSignal): Promise<AdminConsentSettings> {
  return apiClient.get('/ads/consent', AdminConsentSettingsSchema, withSignal(signal));
}

/** `PUT /ads/consent`: the whole group, from the `updatedAt` the form loaded. */
export function saveConsentSettings(body: SaveConsentSettingsBody): Promise<AdminConsentSettings> {
  return apiClient.send('PUT', '/ads/consent', AdminConsentSettingsSchema, { body });
}

/** `GET /ads/ads-txt`: the saved text and the lines the enabled Google providers need. */
export function getAdsTxt(signal?: AbortSignal): Promise<AdminAdsTxt> {
  return apiClient.get('/ads/ads-txt', AdminAdsTxtSchema, withSignal(signal));
}

/** `PUT /ads/ads-txt`: the whole text, checked line by line by the API too. */
export function saveAdsTxt(body: SaveAdsTxtBody): Promise<AdminAdsTxt> {
  return apiClient.send('PUT', '/ads/ads-txt', AdminAdsTxtSchema, { body });
}

// ── Providers ─────────────────────────────────────────────────────────────────────────────────────────

/** `GET /ads/providers`: the three providers, each with which secrets are set (never their values). */
export function listAdProviders(signal?: AbortSignal): Promise<AdminAdProvider[]> {
  return apiClient.get('/ads/providers', z.array(AdminAdProviderSchema), withSignal(signal));
}

/** `PATCH /ads/providers/:id`: switch, public values and secrets (a secret is sent, never read back). */
export function updateAdProvider(
  providerId: string,
  body: UpdateAdProviderBody,
): Promise<AdminAdProvider> {
  return apiClient.send('PATCH', idPath('providers', providerId), AdminAdProviderSchema, { body });
}

/** `POST /ads/providers/:id/test-connection`: what can be checked without the provider's own API. */
export function testAdProviderConnection(providerId: string): Promise<AdProviderCheck> {
  return apiClient.send(
    'POST',
    `${idPath('providers', providerId)}/test-connection`,
    AdProviderCheckSchema,
  );
}

// ── Placements ────────────────────────────────────────────────────────────────────────────────────────

/** `GET /ads/placements`: every placement, the six of the website first. */
export function listAdPlacements(signal?: AbortSignal): Promise<AdminAdPlacement[]> {
  return apiClient.get('/ads/placements', z.array(AdminAdPlacementSchema), withSignal(signal));
}

/** `POST /ads/placements`: a homepage placement. */
export function createAdPlacement(body: CreateAdPlacementBody): Promise<AdminAdPlacement> {
  return apiClient.send('POST', '/ads/placements', AdminAdPlacementSchema, { body });
}

/** `PATCH /ads/placements/:id`. */
export function updateAdPlacement(
  placementId: string,
  body: UpdateAdPlacementBody,
): Promise<AdminAdPlacement> {
  return apiClient.send('PATCH', idPath('placements', placementId), AdminAdPlacementSchema, {
    body,
  });
}

/** `DELETE /ads/placements/:id`: refused for the website's own placements. */
export function deleteAdPlacement(placementId: string): Promise<void> {
  return apiClient.sendWithoutData('DELETE', idPath('placements', placementId));
}

// ── Ad units ──────────────────────────────────────────────────────────────────────────────────────────

/** `GET /ads/units`. */
export function listAdUnits(signal?: AbortSignal): Promise<AdminAdUnit[]> {
  return apiClient.get('/ads/units', z.array(AdminAdUnitSchema), withSignal(signal));
}

/** `POST /ads/units`. */
export function createAdUnit(body: CreateAdUnitBody): Promise<AdminAdUnit> {
  return apiClient.send('POST', '/ads/units', AdminAdUnitSchema, { body });
}

/** `PATCH /ads/units/:id`. */
export function updateAdUnit(unitId: string, body: UpdateAdUnitBody): Promise<AdminAdUnit> {
  return apiClient.send('PATCH', idPath('units', unitId), AdminAdUnitSchema, { body });
}

/** `DELETE /ads/units/:id`. */
export function deleteAdUnit(unitId: string): Promise<void> {
  return apiClient.sendWithoutData('DELETE', idPath('units', unitId));
}

// ── Campaigns ─────────────────────────────────────────────────────────────────────────────────────────

/** `GET /ads/campaigns`: one page of our promotions and direct sponsorships, by status, newest start first. */
export function listAdCampaigns(
  params: ListAdCampaignsQuery,
  signal?: AbortSignal,
): Promise<ListResult<AdminAdCampaign>> {
  return apiClient.list('/ads/campaigns', AdminAdCampaignSchema, {
    query: params,
    ...withSignal(signal),
  });
}

/**
 * The campaigns that may still show: running and scheduled, up to a full page of each. The campaign
 * dialog compares a campaign's dates and placements with these to warn about overlaps; an ended or
 * switched-off campaign never overlaps.
 */
export async function listActiveAdCampaigns(signal?: AbortSignal): Promise<AdminAdCampaign[]> {
  const pages = await Promise.all(
    (['RUNNING', 'SCHEDULED'] as const).map((status) =>
      listAdCampaigns({ page: 1, pageSize: PAGE_SIZE_MAX, status, sort: '-startsAt' }, signal),
    ),
  );
  return pages.flatMap((page) => page.data);
}

/** `POST /ads/campaigns`. */
export function createAdCampaign(body: CreateAdCampaignBody): Promise<AdminAdCampaign> {
  return apiClient.send('POST', '/ads/campaigns', AdminAdCampaignSchema, { body });
}

/** `PUT /ads/campaigns/:id`: every field, as the form replaces the campaign. */
export function updateAdCampaign(
  campaignId: string,
  body: UpdateAdCampaignBody,
): Promise<AdminAdCampaign> {
  return apiClient.send('PUT', idPath('campaigns', campaignId), AdminAdCampaignSchema, { body });
}

/** `DELETE /ads/campaigns/:id`. */
export function deleteAdCampaign(campaignId: string): Promise<void> {
  return apiClient.sendWithoutData('DELETE', idPath('campaigns', campaignId));
}

// ── Reports ───────────────────────────────────────────────────────────────────────────────────────────

export type AdReportParams = { from: string; to: string; breakdown: AdReportBreakdown };

/** `GET /ads/reports`: provider-reported numbers only; empty while no provider has approved the site. */
export function getAdReport(params: AdReportParams, signal?: AbortSignal): Promise<AdReport> {
  return apiClient.get('/ads/reports', AdReportSchema, { query: params, ...withSignal(signal) });
}
