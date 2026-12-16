/**
 * Builds `GET /v1/ads/config` (P5-BE-07; decision 0027 point 5) from what the database holds. A pure
 * function: the service loads the rows, this decides what the website may see, field by field.
 *
 * Rules:
 * - Emergency off (`adsEnabled: false`): exactly `ADS_OFF_CONFIG`, with the consent settings as configured.
 * - Providers are listed only while enabled, with their public ids.
 * - Placements are listed only while enabled. In test mode every enabled placement is listed (the website
 *   draws the `test` provider in it); otherwise only when what fills it works:
 *   - `adsense_display`: the provider is enabled with a publisher id and an enabled AdSense unit is linked;
 *   - `internal_promo`: the provider is enabled and at least one enabled campaign with a ready image has not
 *     ended. Campaigns come with their dates (the website applies them), highest priority first.
 * - In-game formats: both in test mode; otherwise the formats of the enabled H5 Games Ads units, while that
 *   provider is enabled with a publisher id and pre-game or mid-game ads are allowed.
 */
import {
  ADS_OFF_CONFIG,
  IN_GAME_AD_FORMATS,
  type AdCampaignKind,
  type AdDevice,
  type AdFormat,
  type AdPageType,
  type AdPlacementSizes,
  type AdProviderKey,
  type AdsSettings,
  type ConsentSettings,
  type InGameAdFormat,
  type PublicAdCampaign,
  type PublicAdPlacement,
  type PublicAdsConfig,
} from '@zappyo/validation';

export interface ConfigProvider {
  key: AdProviderKey;
  isEnabled: boolean;
  publisherId: string | null;
  adChannelId: string | null;
}

export interface ConfigCampaign {
  id: string;
  kind: AdCampaignKind;
  isEnabled: boolean;
  startsAt: Date;
  endsAt: Date | null;
  priority: number;
  altText: string;
  targetUrl: string;
  /** The image as the public sees it; `null` when it is not ready (or deleted). */
  image: { url: string; width: number; height: number } | null;
}

export interface ConfigPlacement {
  key: string;
  isEnabled: boolean;
  pageTypes: readonly AdPageType[];
  devices: readonly AdDevice[];
  sizes: AdPlacementSizes;
  filledBy: AdProviderKey | null;
  /** The linked ad unit, if any. */
  unit: { provider: AdProviderKey; providerUnitId: string; isEnabled: boolean } | null;
  campaigns: readonly ConfigCampaign[];
}

export interface ConfigUnit {
  provider: AdProviderKey;
  format: AdFormat;
  isEnabled: boolean;
}

export interface AdsConfigSource {
  ads: AdsSettings;
  consent: ConsentSettings;
  providers: readonly ConfigProvider[];
  /** In the order the website lists them. */
  placements: readonly ConfigPlacement[];
  /** Every ad unit; only the in-game ones are read here. */
  units: readonly ConfigUnit[];
  now: Date;
}

function consentOf(consent: ConsentSettings): PublicAdsConfig['consent'] {
  return {
    requireConsent: consent.requireConsent,
    tool: consent.tool,
    toolId: consent.toolId,
    withoutConsent: consent.withoutConsent,
  };
}

/** Enabled campaigns with a ready image that have not ended, highest priority first. */
function liveCampaignsOf(campaigns: readonly ConfigCampaign[], now: Date): PublicAdCampaign[] {
  const live: PublicAdCampaign[] = [];
  for (const campaign of campaigns) {
    const hasEnded = campaign.endsAt !== null && campaign.endsAt <= now;
    if (!campaign.isEnabled || hasEnded || campaign.image === null) {
      continue;
    }
    live.push({
      id: campaign.id,
      kind: campaign.kind,
      imageUrl: campaign.image.url,
      imageWidth: campaign.image.width,
      imageHeight: campaign.image.height,
      altText: campaign.altText,
      targetUrl: campaign.targetUrl,
      startsAt: campaign.startsAt.toISOString(),
      endsAt: campaign.endsAt?.toISOString() ?? null,
      priority: campaign.priority,
    });
  }
  // Highest priority first; the earlier start first between equals, then by id so the order never wobbles.
  return live.sort(
    (left, right) =>
      right.priority - left.priority ||
      left.startsAt.localeCompare(right.startsAt) ||
      left.id.localeCompare(right.id),
  );
}

/** What fills a placement now, or `null` when nothing can. */
function fillerOf(
  placement: ConfigPlacement,
  providers: ReadonlyMap<AdProviderKey, ConfigProvider>,
  now: Date,
): Pick<PublicAdPlacement, 'unitId' | 'campaigns'> | null {
  if (placement.filledBy === null) {
    return null;
  }
  const provider = providers.get(placement.filledBy);
  if (provider === undefined) {
    return null;
  }
  if (placement.filledBy === 'adsense_display') {
    const unit = placement.unit;
    if (
      provider.publisherId === null ||
      unit === null ||
      !unit.isEnabled ||
      unit.provider !== 'adsense_display' ||
      unit.providerUnitId === ''
    ) {
      return null;
    }
    return { unitId: unit.providerUnitId, campaigns: [] };
  }
  if (placement.filledBy === 'internal_promo') {
    const campaigns = liveCampaignsOf(placement.campaigns, now);
    return campaigns.length > 0 ? { unitId: null, campaigns } : null;
  }
  return null;
}

function inGameFormatsOf(
  source: AdsConfigSource,
  h5: ConfigProvider | undefined,
): InGameAdFormat[] {
  if (source.ads.testMode) {
    return [...IN_GAME_AD_FORMATS];
  }
  const allowed = source.ads.preGameAdsEnabled || source.ads.midGameAdsEnabled;
  if (h5 === undefined || h5.publisherId === null || !allowed) {
    return [];
  }
  const served = new Set(
    source.units
      .filter((unit) => unit.isEnabled && unit.provider === 'h5_games_ads')
      .map((unit) => unit.format),
  );
  return IN_GAME_AD_FORMATS.filter((format) => served.has(format));
}

export function buildPublicAdsConfig(source: AdsConfigSource): PublicAdsConfig {
  const { ads, now } = source;
  if (!ads.adsEnabled) {
    return { ...ADS_OFF_CONFIG, consent: consentOf(source.consent) };
  }
  const enabled = new Map(
    source.providers
      .filter((provider) => provider.isEnabled)
      .map((provider) => [provider.key, provider]),
  );

  const placements: PublicAdPlacement[] = [];
  for (const placement of source.placements) {
    if (!placement.isEnabled) {
      continue;
    }
    const filler = fillerOf(placement, enabled, now);
    if (filler === null && !ads.testMode) {
      continue;
    }
    placements.push({
      key: placement.key,
      pageTypes: [...placement.pageTypes],
      devices: [...placement.devices],
      sizes: placement.sizes,
      filledBy: placement.filledBy,
      unitId: filler?.unitId ?? null,
      campaigns: filler?.campaigns ?? [],
    });
  }

  const formats = inGameFormatsOf(source, enabled.get('h5_games_ads'));
  return {
    isEnabled: true,
    testMode: ads.testMode,
    providers: [...enabled.values()].map((provider) => ({
      key: provider.key,
      publisherId: provider.key === 'internal_promo' ? null : provider.publisherId,
      adChannelId: provider.key === 'h5_games_ads' ? provider.adChannelId : null,
    })),
    placements,
    inGame: {
      formats,
      // Test mode serves both formats through the code-only `test` provider, which is not a provider key.
      provider: !ads.testMode && formats.length > 0 ? 'h5_games_ads' : null,
      preGameAdsEnabled: ads.preGameAdsEnabled,
      midGameAdsEnabled: ads.midGameAdsEnabled,
      interstitialMinSeconds: ads.interstitialMinSeconds,
      interstitialMaxPerSession: ads.interstitialMaxPerSession,
    },
    consent: consentOf(source.consent),
  };
}
