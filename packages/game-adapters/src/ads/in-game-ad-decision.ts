/**
 * Whether an in-game ad may run now (P5-FE-08 mid-game, P5-FE-10 pre-game; ads-and-consent.md section 5).
 * The host decides everything; the provider only shows the ad. Checked in this order, the first "no" wins:
 *
 * 1. the emergency switch (`isEnabled`);
 * 2. the game's own ads switch (`isAdsEnabled`);
 * 3. mid-game only: the game's SDK capability for the format (`ADS_INTERSTITIAL`, `ADS_REWARDED`), as the
 *    messenger already checks; a pre-game ad runs before the game loads, so it needs none;
 * 4. an approved in-game provider (`inGame.provider`), or test mode, which uses `test`;
 * 5. the format is on offer (`inGame.formats`);
 * 6. the moment's switch (`preGameAdsEnabled`, `midGameAdsEnabled`); a pre-game ad is an interstitial;
 * 7. consent for ads;
 * 8. interstitials only: the frequency limit.
 */
import type { AdBreakMoment, AdProviderName, ConsentState } from '@zappyo/ad-providers';
import type { SdkCapability } from '@zappyo/game-sdk';
import type { InGameAdFormat, PublicAdsConfig } from '@zappyo/validation';

import type { AdFrequencyLimit } from './ad-frequency.js';

/** One in-game ad the host is asked for. */
export interface InGameAdRequest {
  readonly format: InGameAdFormat;
  readonly moment: AdBreakMoment;
}

/** Why an in-game ad does not run, in the order of the checks. */
export const IN_GAME_AD_REFUSALS = [
  'ads-off',
  'game-ads-off',
  'no-capability',
  'no-provider',
  'format-not-offered',
  'moment-off',
  'no-consent',
  'too-soon',
  'session-limit',
] as const;
export type InGameAdRefusal = (typeof IN_GAME_AD_REFUSALS)[number];

export type InGameAdDecision =
  | { readonly allowed: true; readonly provider: AdProviderName }
  | { readonly allowed: false; readonly reason: InGameAdRefusal };

/** What the decision reads. */
export interface InGameAdContext {
  readonly config: PublicAdsConfig;
  readonly game: {
    readonly capabilities: readonly SdkCapability[];
    readonly isAdsEnabled: boolean;
  };
  readonly consent: ConsentState;
  readonly frequency: Pick<AdFrequencyLimit, 'check'>;
}

const FORMAT_CAPABILITIES: { readonly [Format in InGameAdFormat]: SdkCapability } = {
  INTERSTITIAL: 'ADS_INTERSTITIAL',
  REWARDED: 'ADS_REWARDED',
};

function refuse(reason: InGameAdRefusal): InGameAdDecision {
  return { allowed: false, reason };
}

/** The provider that serves in-game ads: `test` in test mode, otherwise the approved one, or none. */
function providerOf(config: PublicAdsConfig): AdProviderName | null {
  return config.testMode ? 'test' : config.inGame.provider;
}

/** Decides one in-game ad. Pure: it never records anything. */
export function decideInGameAd(
  request: InGameAdRequest,
  context: InGameAdContext,
): InGameAdDecision {
  const { config, game, consent } = context;
  const { inGame } = config;
  if (!config.isEnabled) {
    return refuse('ads-off');
  }
  if (!game.isAdsEnabled) {
    return refuse('game-ads-off');
  }
  const capability = FORMAT_CAPABILITIES[request.format];
  if (request.moment === 'mid-game' && !game.capabilities.includes(capability)) {
    return refuse('no-capability');
  }
  const provider = providerOf(config);
  if (provider === null) {
    return refuse('no-provider');
  }
  if (!inGame.formats.includes(request.format)) {
    return refuse('format-not-offered');
  }
  const isPreGame = request.moment === 'pre-game';
  const isMomentOn = isPreGame
    ? inGame.preGameAdsEnabled && request.format === 'INTERSTITIAL'
    : inGame.midGameAdsEnabled;
  if (!isMomentOn) {
    return refuse('moment-off');
  }
  if (!consent.adsAllowed) {
    return refuse('no-consent');
  }
  if (request.format === 'INTERSTITIAL') {
    const verdict = context.frequency.check();
    if (verdict !== 'ok') {
      return refuse(verdict);
    }
  }
  return { allowed: true, provider };
}
