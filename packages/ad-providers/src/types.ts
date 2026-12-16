/**
 * What every ad provider shares (kyp/frontend/ads-and-consent.md section 4). Pages, `AdSlot` and the
 * player talk to the registry only; adding a provider means writing one adapter and registering it.
 */
import type { AdFormat, AdProviderKey, InGameAdFormat, PublicAdCampaign } from '@zappyo/validation';

import type { ConsentState } from './consent.js';

/** Every provider the code has an adapter for: the seeded providers and `test`, which test mode uses. */
export type AdProviderName = AdProviderKey | 'test';

/** What filling a display slot came to. */
export const DISPLAY_OUTCOMES = [
  'filled',
  'unfilled',
  'blocked',
  'no_consent',
  'error',
  'timeout',
] as const;
export type DisplayOutcome = (typeof DISPLAY_OUTCOMES)[number];

/**
 * What an ad break came to: `shown` (watched to the end) or `skipped` (closed early), or one of the
 * failures of a display slot. Only `shown` can carry a reward.
 */
export const AD_BREAK_OUTCOMES = [
  'shown',
  'skipped',
  'unfilled',
  'blocked',
  'no_consent',
  'error',
  'timeout',
] as const;
export type AdBreakOutcome = (typeof AD_BREAK_OUTCOMES)[number];

/**
 * Why the registry or an adapter gave its outcome, for the logs; never shown to visitors. The registry's
 * own are `unknown-provider`, `format-not-served` and `adapter-threw`.
 */
export type AdResultDetail = string;

/** The result of filling a display slot. Adapters resolve with it; they never throw. */
export interface DisplayFillResult {
  readonly outcome: DisplayOutcome;
  readonly detail?: AdResultDetail;
}

/** The result of an ad break. `rewarded` is true only when the provider's own reward callback fired. */
export interface AdBreakResult {
  readonly outcome: AdBreakOutcome;
  readonly rewarded: boolean;
  readonly detail?: AdResultDetail;
}

/** What the slot asks a provider for: one placement, its reserved box and the rules for this page. */
export interface DisplaySlotRequest {
  /** The placement's key, for example `game_below_player`. */
  readonly placementKey: string;
  /** The reserved box on this device, in CSS pixels. */
  readonly width: number;
  readonly height: number;
  /** The AdSense unit (slot) id, for `adsense_display`. */
  readonly unitId: string | null;
  /** The campaigns that have not ended, for `internal_promo`. */
  readonly campaigns: readonly PublicAdCampaign[];
  /** When the slot is drawn: campaign dates are applied against it. */
  readonly now: Date;
  /** The visitor's consent at the time of this request (a change applies to the next request). */
  readonly consent: ConsentState;
  /** The page is directed at children: never personalised ads, whatever the consent (section 8). */
  readonly childDirected: boolean;
  /** Admin test mode: mark the request as a test with the provider's own flag. */
  readonly testMode: boolean;
}

/** When an in-game break is asked for: before the game loads (Play) or at a break the game chose. */
export type AdBreakMoment = 'pre-game' | 'mid-game';

/** What the player asks a provider for: one in-game ad break. */
export interface AdBreakRequest {
  readonly format: InGameAdFormat;
  readonly moment: AdBreakMoment;
  /** The game's slug, given to the provider as the break's name where it takes one. */
  readonly gameSlug: string;
  readonly consent: ConsentState;
  readonly childDirected: boolean;
  readonly testMode: boolean;
  /**
   * Where a host-drawn break goes (the `test` provider's box inside the host's overlay). Providers that draw
   * their own ad (H5 Games Ads) ignore it.
   */
  readonly container?: HTMLElement;
}

/** The result of `load`: whether the provider is ready to be asked for ads. */
export interface AdLoadResult {
  readonly outcome: 'loaded' | 'blocked' | 'no_consent' | 'error' | 'timeout';
  readonly detail?: AdResultDetail;
}

/** One ad provider behind the common interface. Every method resolves; none throws. */
export interface AdProviderAdapter {
  /** Unique name, for example `adsense_display`. */
  readonly name: AdProviderName;
  /** The formats this provider can serve. */
  readonly formats: readonly AdFormat[];
  /**
   * Checks the provider's public configuration with its schema and loads its script once. Loads nothing
   * when the configuration is invalid or consent does not allow it.
   */
  load(config: unknown, consent: ConsentState): Promise<AdLoadResult>;
  /** Fills a display slot in `target`, the reserved box. */
  fillDisplay(target: HTMLElement, slot: DisplaySlotRequest): Promise<DisplayFillResult>;
  /** Shows an in-game ad break. Resolves when the game may continue. */
  showAdBreak?(request: AdBreakRequest): Promise<AdBreakResult>;
  /** Removes what the adapter drew in `target`. */
  clear(target: HTMLElement): void;
}

/** True when personalised ads may be asked for: consent allows them and the page is not child-directed. */
export function allowsPersonalisedAds(request: {
  readonly consent: ConsentState;
  readonly childDirected: boolean;
}): boolean {
  return request.consent.personalisedAdsAllowed && !request.childDirected;
}
