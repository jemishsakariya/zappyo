/**
 * The host side of in-game ads (P5-FE-08, P5-FE-10): decides with `decideInGameAd`, runs an allowed
 * break through the page's provider call, counts shown interstitials, and gives the game its answer.
 * The player controller calls it; the pause, the resume and the guard against a break that never ends
 * are the controller's (`player-controller.ts`).
 *
 * The request it sends the provider carries the page's consent at that moment and the child-directed flag
 * of the game (`ageClassification` `CHILD_DIRECTED`, or the whole site), which forces non-personalised ads
 * whatever the consent (ads-and-consent.md section 8).
 */
import type {
  AdBreakRequest,
  AdBreakResult,
  AdProviderName,
  ConsentState,
} from '@zappyo/ad-providers';
import type { MessagePayload, SdkCapability } from '@zappyo/game-sdk';
import type { AgeClassification, PublicAdsConfig } from '@zappyo/validation';

import { createAdFrequencyLimit, type AdFrequencyLimit } from './ad-frequency.js';
import {
  decideInGameAd,
  type InGameAdDecision,
  type InGameAdRequest,
} from './in-game-ad-decision.js';

/** The answer a game gets for `requestAd` (the SDK's `ad_result`). */
export type AdBreakAnswer = MessagePayload<'ad_result'>;

/** No ad: what every refusal and failure answers. */
export const AD_UNAVAILABLE: AdBreakAnswer = { status: 'unavailable', rewarded: false };

/** What the player needs for in-game ads. Neither method throws; `run` always resolves. */
export interface AdBreakHost {
  /** Whether this ad may run now. Changes nothing: the player asks before it pauses the game. */
  readonly decide: (request: InGameAdRequest) => InGameAdDecision;
  /** Runs the break and resolves with the game's answer once the game may continue. */
  readonly run: (request: InGameAdRequest) => Promise<AdBreakAnswer>;
}

/** The game fields in-game ads read: its runtime capabilities and public ad rules. */
export interface AdBreakGame {
  readonly slug: string;
  readonly capabilities: readonly SdkCapability[];
  readonly isAdsEnabled: boolean;
  readonly ageClassification: AgeClassification;
}

export interface AdBreakHostOptions {
  readonly config: PublicAdsConfig;
  readonly game: AdBreakGame;
  /** The visitor's consent now (it may change during the visit). */
  readonly consent: () => ConsentState;
  /** Shows the break through the provider: the website passes the ad registry's `showAdBreak`. */
  readonly showAdBreak: (
    provider: AdProviderName,
    request: AdBreakRequest,
  ) => Promise<AdBreakResult>;
  /** One limit for the whole visit; a new one from the configuration when not given. */
  readonly frequency?: AdFrequencyLimit;
  readonly isSiteChildDirected?: boolean;
}

/** The game's answer for a provider result: a reward only for a shown ad the provider rewarded. */
export function adBreakAnswerOf(result: AdBreakResult): AdBreakAnswer {
  if (result.outcome === 'shown') {
    return { status: 'shown', rewarded: result.rewarded };
  }
  if (result.outcome === 'skipped') {
    return { status: 'skipped', rewarded: false };
  }
  return AD_UNAVAILABLE;
}

/** Creates the host for one game page. */
export function createAdBreakHost(options: AdBreakHostOptions): AdBreakHost {
  const { config, game } = options;
  const frequency =
    options.frequency ??
    createAdFrequencyLimit({
      minSeconds: config.inGame.interstitialMinSeconds,
      maxPerSession: config.inGame.interstitialMaxPerSession,
    });
  const isChildDirected =
    options.isSiteChildDirected === true || game.ageClassification === 'CHILD_DIRECTED';

  function decide(request: InGameAdRequest): InGameAdDecision {
    return decideInGameAd(request, { config, game, consent: options.consent(), frequency });
  }

  async function run(request: InGameAdRequest): Promise<AdBreakAnswer> {
    const decision = decide(request);
    if (!decision.allowed) {
      return AD_UNAVAILABLE;
    }
    let result: AdBreakResult;
    try {
      result = await options.showAdBreak(decision.provider, {
        format: request.format,
        moment: request.moment,
        gameSlug: game.slug,
        consent: options.consent(),
        childDirected: isChildDirected,
        testMode: config.testMode,
      });
    } catch {
      return AD_UNAVAILABLE;
    }
    if (request.format === 'INTERSTITIAL' && result.outcome === 'shown') {
      frequency.record();
    }
    return adBreakAnswerOf(result);
  }

  return { decide, run };
}
