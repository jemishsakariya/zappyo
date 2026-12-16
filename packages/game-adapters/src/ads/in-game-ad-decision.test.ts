import { FULL_CONSENT, NO_CONSENT } from '@zappyo/ad-providers';
import { describe, expect, it } from 'vitest';

import type { AdFrequencyVerdict } from './ad-frequency.js';
import {
  decideInGameAd,
  IN_GAME_AD_REFUSALS,
  type InGameAdContext,
  type InGameAdRequest,
} from './in-game-ad-decision.js';
import { IN_GAME_CONFIG, inGameConfig } from './in-game-ad.test-helpers.js';

const MID_INTERSTITIAL: InGameAdRequest = { format: 'INTERSTITIAL', moment: 'mid-game' };
const MID_REWARDED: InGameAdRequest = { format: 'REWARDED', moment: 'mid-game' };
const PRE_GAME: InGameAdRequest = { format: 'INTERSTITIAL', moment: 'pre-game' };

function context(changes: Partial<InGameAdContext> = {}, verdict: AdFrequencyVerdict = 'ok') {
  return {
    config: IN_GAME_CONFIG,
    game: { capabilities: ['LIFECYCLE', 'ADS_INTERSTITIAL', 'ADS_REWARDED'], isAdsEnabled: true },
    consent: FULL_CONSENT,
    frequency: { check: () => verdict },
    ...changes,
  } satisfies InGameAdContext;
}

describe('decideInGameAd', () => {
  it('allows each format mid-game, and the pre-game interstitial, through the approved provider', () => {
    for (const request of [MID_INTERSTITIAL, MID_REWARDED, PRE_GAME]) {
      expect(decideInGameAd(request, context())).toEqual({
        allowed: true,
        provider: 'h5_games_ads',
      });
    }
  });

  it('uses the test provider in test mode, also with no provider approved', () => {
    const config = inGameConfig({ provider: null }, { testMode: true });
    expect(decideInGameAd(MID_REWARDED, context({ config }))).toEqual({
      allowed: true,
      provider: 'test',
    });
  });

  it.each([
    ['ads-off', MID_INTERSTITIAL, context({ config: inGameConfig({}, { isEnabled: false }) })],
    [
      'game-ads-off',
      MID_INTERSTITIAL,
      context({ game: { capabilities: ['ADS_INTERSTITIAL'], isAdsEnabled: false } }),
    ],
    [
      'no-capability',
      MID_REWARDED,
      context({ game: { capabilities: ['ADS_INTERSTITIAL'], isAdsEnabled: true } }),
    ],
    ['no-provider', MID_INTERSTITIAL, context({ config: inGameConfig({ provider: null }) })],
    [
      'format-not-offered',
      MID_REWARDED,
      context({ config: inGameConfig({ formats: ['INTERSTITIAL'] }) }),
    ],
    [
      'moment-off',
      MID_INTERSTITIAL,
      context({ config: inGameConfig({ midGameAdsEnabled: false }) }),
    ],
    ['moment-off', PRE_GAME, context({ config: inGameConfig({ preGameAdsEnabled: false }) })],
    ['no-consent', MID_INTERSTITIAL, context({ consent: NO_CONSENT })],
    ['too-soon', MID_INTERSTITIAL, context({}, 'too-soon')],
    ['session-limit', PRE_GAME, context({}, 'session-limit')],
  ] as const)('refuses with %s', (reason, request, ctx) => {
    expect(decideInGameAd(request, ctx)).toEqual({ allowed: false, reason });
  });

  it('lists the reasons in the order they are checked', () => {
    expect(IN_GAME_AD_REFUSALS).toEqual([
      'ads-off',
      'game-ads-off',
      'no-capability',
      'no-provider',
      'format-not-offered',
      'moment-off',
      'no-consent',
      'too-soon',
      'session-limit',
    ]);
  });

  it('gives the first reason when several apply', () => {
    const everythingOff = context(
      {
        config: inGameConfig({ provider: null, midGameAdsEnabled: false }, { isEnabled: false }),
        game: { capabilities: [], isAdsEnabled: false },
        consent: NO_CONSENT,
      },
      'too-soon',
    );
    expect(decideInGameAd(MID_INTERSTITIAL, everythingOff)).toEqual({
      allowed: false,
      reason: 'ads-off',
    });
    const noConsentAndTooSoon = context({ consent: NO_CONSENT }, 'too-soon');
    expect(decideInGameAd(MID_INTERSTITIAL, noConsentAndTooSoon)).toEqual({
      allowed: false,
      reason: 'no-consent',
    });
  });

  it('needs no SDK capability before the game loads', () => {
    const noCapabilities = context({ game: { capabilities: [], isAdsEnabled: true } });
    expect(decideInGameAd(PRE_GAME, noCapabilities)).toMatchObject({ allowed: true });
  });

  it('never runs a rewarded ad before the game', () => {
    expect(decideInGameAd({ format: 'REWARDED', moment: 'pre-game' }, context())).toEqual({
      allowed: false,
      reason: 'moment-off',
    });
  });

  it('does not limit rewarded ads by frequency: the player chose them', () => {
    expect(decideInGameAd(MID_REWARDED, context({}, 'session-limit'))).toMatchObject({
      allowed: true,
    });
  });

  it('allows ads without personalised-ads consent: those ads are non-personalised', () => {
    const consent = { adsAllowed: true, personalisedAdsAllowed: false, analyticsAllowed: false };
    expect(decideInGameAd(MID_INTERSTITIAL, context({ consent }))).toMatchObject({
      allowed: true,
    });
  });
});
