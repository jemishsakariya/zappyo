import {
  createAdProviderRegistry,
  createTestAdProvider,
  FULL_CONSENT,
  NO_CONSENT,
  type AdBreakRequest,
  type AdBreakResult,
  type AdProviderName,
  type ConsentState,
} from '@zappyo/ad-providers';
import { describe, expect, it, vi } from 'vitest';

import { createAdFrequencyLimit } from './ad-frequency.js';
import {
  AD_UNAVAILABLE,
  adBreakAnswerOf,
  createAdBreakHost,
  type AdBreakGame,
  type AdBreakHostOptions,
} from './ad-break-host.js';
import { IN_GAME_CONFIG, inGameConfig } from './in-game-ad.test-helpers.js';

const GAME: AdBreakGame = {
  slug: 'car-racing',
  capabilities: ['ADS_INTERSTITIAL', 'ADS_REWARDED'],
  isAdsEnabled: true,
  ageClassification: 'ALL_AGES',
};

type ShowAdBreak = (provider: AdProviderName, request: AdBreakRequest) => Promise<AdBreakResult>;

function setUp(changes: Partial<AdBreakHostOptions> = {}, result?: AdBreakResult) {
  const showAdBreak = vi.fn<ShowAdBreak>(() =>
    Promise.resolve(result ?? { outcome: 'shown', rewarded: false }),
  );
  const host = createAdBreakHost({
    config: IN_GAME_CONFIG,
    game: GAME,
    consent: () => FULL_CONSENT,
    showAdBreak,
    ...changes,
  });
  return { host, showAdBreak };
}

const INTERSTITIAL = { format: 'INTERSTITIAL', moment: 'mid-game' } as const;
const REWARDED = { format: 'REWARDED', moment: 'mid-game' } as const;

describe('adBreakAnswerOf', () => {
  it('passes a reward on only for a shown ad', () => {
    expect(adBreakAnswerOf({ outcome: 'shown', rewarded: true })).toEqual({
      status: 'shown',
      rewarded: true,
    });
    expect(adBreakAnswerOf({ outcome: 'shown', rewarded: false })).toEqual({
      status: 'shown',
      rewarded: false,
    });
    expect(adBreakAnswerOf({ outcome: 'skipped', rewarded: true })).toEqual({
      status: 'skipped',
      rewarded: false,
    });
  });

  it.each(['unfilled', 'blocked', 'no_consent', 'error', 'timeout'] as const)(
    'answers %s as no ad',
    (outcome) => {
      expect(adBreakAnswerOf({ outcome, rewarded: true })).toEqual(AD_UNAVAILABLE);
    },
  );
});

describe('createAdBreakHost', () => {
  it('decides without showing or counting anything', () => {
    const { host, showAdBreak } = setUp();
    expect(host.decide(INTERSTITIAL)).toEqual({ allowed: true, provider: 'h5_games_ads' });
    expect(host.decide(INTERSTITIAL)).toEqual({ allowed: true, provider: 'h5_games_ads' });
    expect(showAdBreak).not.toHaveBeenCalled();
  });

  it('runs an allowed break through the approved provider with the full request', async () => {
    const { host, showAdBreak } = setUp({}, { outcome: 'shown', rewarded: true });
    await expect(host.run(REWARDED)).resolves.toEqual({ status: 'shown', rewarded: true });
    expect(showAdBreak).toHaveBeenCalledWith('h5_games_ads', {
      format: 'REWARDED',
      moment: 'mid-game',
      gameSlug: 'car-racing',
      consent: FULL_CONSENT,
      childDirected: false,
      testMode: false,
    });
  });

  it('decides again when it runs, and answers no ad without calling the provider', async () => {
    let consent: ConsentState = FULL_CONSENT;
    const { host, showAdBreak } = setUp({ consent: () => consent });
    consent = NO_CONSENT;
    await expect(host.run(INTERSTITIAL)).resolves.toEqual(AD_UNAVAILABLE);
    expect(showAdBreak).not.toHaveBeenCalled();
  });

  it('answers no ad when the provider call rejects', async () => {
    const { host, showAdBreak } = setUp();
    showAdBreak.mockRejectedValueOnce(new Error('provider failed'));
    await expect(host.run(INTERSTITIAL)).resolves.toEqual(AD_UNAVAILABLE);
  });

  it('counts a shown interstitial, so the next one waits for the gap', async () => {
    const { host } = setUp();
    await host.run(INTERSTITIAL);
    expect(host.decide(INTERSTITIAL)).toEqual({ allowed: false, reason: 'too-soon' });
    // Rewarded ads stay allowed.
    expect(host.decide(REWARDED)).toMatchObject({ allowed: true });
  });

  it('does not count an interstitial that was not shown, nor a rewarded ad', async () => {
    const frequency = createAdFrequencyLimit({ minSeconds: 180, maxPerSession: 6 });
    const record = vi.spyOn(frequency, 'record');
    const unfilled = setUp({ frequency }, { outcome: 'unfilled', rewarded: false });
    await unfilled.host.run(INTERSTITIAL);
    const rewarded = setUp({ frequency }, { outcome: 'shown', rewarded: true });
    await rewarded.host.run(REWARDED);
    expect(record).not.toHaveBeenCalled();
  });

  it('takes its limit from the configuration when none is given', async () => {
    const config = inGameConfig({ interstitialMaxPerSession: 1, interstitialMinSeconds: 0 });
    const { host } = setUp({ config });
    await host.run(INTERSTITIAL);
    expect(host.decide(INTERSTITIAL)).toEqual({ allowed: false, reason: 'session-limit' });
  });

  it('marks test mode on the request and runs the test provider', async () => {
    const config = inGameConfig({ provider: null }, { testMode: true });
    const { host, showAdBreak } = setUp({ config });
    await host.run(INTERSTITIAL);
    expect(showAdBreak).toHaveBeenCalledWith('test', expect.objectContaining({ testMode: true }));
  });

  describe('child-directed games (P5-FE-11)', () => {
    it('marks the request of a CHILD_DIRECTED game, whatever the consent', async () => {
      const { host, showAdBreak } = setUp({
        game: { ...GAME, ageClassification: 'CHILD_DIRECTED' },
      });
      await host.run(INTERSTITIAL);
      expect(showAdBreak).toHaveBeenCalledWith(
        'h5_games_ads',
        expect.objectContaining({ childDirected: true, consent: FULL_CONSENT }),
      );
    });

    it('marks every request when the whole site is child-directed', async () => {
      const { host, showAdBreak } = setUp({ isSiteChildDirected: true });
      await host.run(REWARDED);
      expect(showAdBreak).toHaveBeenCalledWith(
        'h5_games_ads',
        expect.objectContaining({ childDirected: true }),
      );
    });
  });

  it('runs end to end through the registry and the test provider', async () => {
    // The test ad ends at once; the registry keeps its real time limit.
    const testProvider = createTestAdProvider({
      schedule: (callback) => {
        queueMicrotask(callback);
        return () => undefined;
      },
    });
    const registry = createAdProviderRegistry({ adapters: [testProvider] });
    const config = inGameConfig({}, { testMode: true });
    const host = createAdBreakHost({
      config,
      game: GAME,
      consent: () => FULL_CONSENT,
      showAdBreak: (provider, request) => registry.showAdBreak(provider, request),
    });
    await expect(host.run(REWARDED)).resolves.toEqual({ status: 'shown', rewarded: true });
    testProvider.setOutcomes({ rewarded: 'skipped' });
    await expect(host.run(REWARDED)).resolves.toEqual({ status: 'skipped', rewarded: false });
    testProvider.setOutcomes({ interstitial: 'unfilled' });
    await expect(host.run(INTERSTITIAL)).resolves.toEqual(AD_UNAVAILABLE);
  });
});
