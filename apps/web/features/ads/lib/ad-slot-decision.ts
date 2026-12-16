/*
 * Whether a placement renders on a page, and with what (P5-FE-03; kyp/frontend/ads-and-consent.md
 * section 7, decision 0027 points 5 and 6). One pure function, called on the server for every slot.
 *
 * The switches are checked in the documented order and the first "off" wins: the emergency switch, the
 * provider, the placement, its page and device rules, the game's own ads switch, the campaign dates (and,
 * for AdSense, a unit to show), then test mode, which puts the `test` provider in place of the real one,
 * and last, for a provider that needs consent, a consent tool when consent is required.
 * Devices are not decided here: the slot is drawn for every device and CSS hides it where the placement
 * does not show (decision 0027 point 6), so the page is the same HTML on every device.
 */
import { pickRunningCampaign, type AdProviderName } from '@zappyo/ad-providers';
import type {
  AdDevice,
  AdPageType,
  AgeClassification,
  PublicAdCampaign,
  PublicAdPlacement,
  PublicAdsConfig,
} from '@zappyo/validation';

/** The per-game rules, from the public game (`isAdsEnabled`, `ageClassification`). */
export type AdGameRules = {
  isAdsEnabled: boolean;
  ageClassification: AgeClassification;
};

export type AdSlotDecisionInput = {
  /** The site's public ad configuration (`GET /v1/ads/config`), or `ADS_OFF_CONFIG` when unreadable. */
  config: PublicAdsConfig;
  pageType: AdPageType;
  /** The game of a game page; `null` on every other page. */
  game: AdGameRules | null;
  placementKey: string;
  /** When the page is drawn: campaign dates are applied against it. */
  now: Date;
  /** The whole site is declared child-directed (ads-and-consent.md section 8). */
  isSiteChildDirected?: boolean;
};

/** Why a slot renders nothing, in the order the switches are checked. */
export const AD_SLOT_OFF_REASONS = [
  'ads-off',
  'provider-off',
  'placement-off',
  'page-type',
  'no-device',
  'game-ads-off',
  'no-campaign',
  'no-unit',
  'no-consent-tool',
] as const;
export type AdSlotOffReason = (typeof AD_SLOT_OFF_REASONS)[number];

/** What the slot draws: the provider and what it fills the box with. */
export type AdSlotFill = {
  placementKey: string;
  /** `test` in test mode, otherwise the placement's provider. */
  provider: AdProviderName;
  /** The AdSense unit id, for `adsense_display`. */
  unitId: string | null;
  /** The campaign chosen at `now`, for `internal_promo`. */
  campaign: PublicAdCampaign | null;
  sizes: PublicAdPlacement['sizes'];
  devices: readonly AdDevice[];
  /** The page is child-directed: every request is tagged and never personalised. */
  isChildDirected: boolean;
  isTestMode: boolean;
};

export type AdSlotDecision =
  { render: false; reason: AdSlotOffReason } | ({ render: true } & AdSlotFill);

function off(reason: AdSlotOffReason): AdSlotDecision {
  return { render: false, reason };
}

/** True when the game or the whole site is directed at children. */
export function isChildDirectedPage(
  game: AdGameRules | null,
  isSiteChildDirected = false,
): boolean {
  return isSiteChildDirected || game?.ageClassification === 'CHILD_DIRECTED';
}

/** True when the placement's provider is switched on (it is listed with the enabled providers). */
function isProviderEnabled(config: PublicAdsConfig, placement: PublicAdPlacement): boolean {
  const { filledBy } = placement;
  return filledBy !== null && config.providers.some((provider) => provider.key === filledBy);
}

/** What fills the slot outside test mode, or the reason nothing can. */
function realFill(
  placement: PublicAdPlacement,
  now: Date,
): { campaign: PublicAdCampaign | null } | { reason: AdSlotOffReason } {
  if (placement.filledBy === 'internal_promo') {
    const campaign = pickRunningCampaign(placement.campaigns, now);
    return campaign === null ? { reason: 'no-campaign' } : { campaign };
  }
  return placement.unitId === null ? { reason: 'no-unit' } : { campaign: null };
}

/**
 * Providers that load nothing from outside and track nothing: our house promotions and the test provider.
 * They show without consent (ads-and-consent.md section 6); every other provider needs it.
 */
const PROVIDERS_WITHOUT_TRACKING: readonly AdProviderName[] = ['internal_promo', 'test'];

/** True when the provider's ads wait for the visitor's consent where consent is required. */
export function needsConsent(provider: AdProviderName): boolean {
  return !PROVIDERS_WITHOUT_TRACKING.includes(provider);
}

/** Decides one slot. Pure: the same input always gives the same answer. */
export function decideAdSlot(input: AdSlotDecisionInput): AdSlotDecision {
  const { config, pageType, game, placementKey, now } = input;
  if (!config.isEnabled) {
    return off('ads-off');
  }
  // The configuration lists only enabled placements: one it does not list is switched off.
  const placement = config.placements.find((candidate) => candidate.key === placementKey);
  if (placement !== undefined && !config.testMode && !isProviderEnabled(config, placement)) {
    return off('provider-off');
  }
  if (placement === undefined) {
    return off('placement-off');
  }
  if (!placement.pageTypes.includes(pageType)) {
    return off('page-type');
  }
  if (placement.devices.length === 0) {
    return off('no-device');
  }
  if (game !== null && !game.isAdsEnabled) {
    return off('game-ads-off');
  }
  const fill = config.testMode ? { campaign: null } : realFill(placement, now);
  if ('reason' in fill) {
    return off(fill.reason);
  }
  const provider = config.testMode || placement.filledBy === null ? 'test' : placement.filledBy;
  // Consent is required and no tool can ask for it: the provider's ad could never show, so no space is kept.
  const { consent } = config;
  if (needsConsent(provider) && consent.requireConsent && consent.tool === 'NONE') {
    return off('no-consent-tool');
  }
  return {
    render: true,
    placementKey,
    provider,
    unitId: config.testMode ? null : placement.unitId,
    campaign: fill.campaign,
    sizes: placement.sizes,
    devices: placement.devices,
    isChildDirected: isChildDirectedPage(game, input.isSiteChildDirected),
    isTestMode: config.testMode,
  };
}
