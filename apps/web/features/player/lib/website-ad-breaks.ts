/*
 * The website's side of in-game ads (P5-FE-08, P5-FE-10; ads-and-consent.md section 5): the player's ad
 * break host (`createAdBreakHost` in `@zappyo/game-adapters`) decides; this file gives it the provider
 * call. The provider is loaded once through the page's registry, then shown in the overlay's box.
 *
 * Only the `test` provider is served from the page today. H5 Games Ads must run inside the game's own
 * frame (decision 0027 point 8) and waits for Google's approval, so the page's registry does not hold it:
 * asked for it, the registry answers `unknown-provider` and the game is told "no ad".
 */
import type {
  AdBreakRequest,
  AdBreakResult,
  AdProviderName,
  ConsentState,
} from '@zappyo/ad-providers';
import type { PublicAdsConfig } from '@zappyo/validation';

import { requestConsentOf, type AdServices } from '@/features/ads';

import { AD_BREAK_CONTAINER_WAIT_MS, type AdBreakContainer } from './ad-break-container';

/** The provider call the ad break host takes (`AdBreakHostOptions['showAdBreak']`). */
export type ShowAdBreak = (
  provider: AdProviderName,
  request: AdBreakRequest,
) => Promise<AdBreakResult>;

/** Loads the provider, waits for the overlay's box, then shows the break in it. Never throws. */
export function createShowAdBreak(
  getServices: () => AdServices,
  container: AdBreakContainer,
): ShowAdBreak {
  return async (provider, request) => {
    const services = getServices();
    const loaded = await services.load(provider, request.consent);
    if (loaded.outcome !== 'loaded') {
      return { outcome: loaded.outcome, rewarded: false };
    }
    const element = await container.next(AD_BREAK_CONTAINER_WAIT_MS);
    return services.registry.showAdBreak(
      provider,
      element === null ? request : { ...request, container: element },
    );
  };
}

/**
 * The consent an in-game break is decided and asked with: the visitor's, or ads without tracking for the
 * `test` provider, which loads nothing and tracks nothing (as for display slots).
 */
export function inGameConsentOf(config: PublicAdsConfig, consent: ConsentState): ConsentState {
  const provider = config.testMode ? 'test' : config.inGame.provider;
  return provider === null ? consent : requestConsentOf({ provider }, consent);
}
