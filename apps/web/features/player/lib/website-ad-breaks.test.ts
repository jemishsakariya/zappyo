import { describe, expect, it, vi } from 'vitest';

import { FULL_CONSENT, NO_CONSENT, type AdBreakRequest } from '@zappyo/ad-providers';

import { createAdServices, UNTRACKED_CONSENT } from '@/features/ads';
import { testModeAdsConfig } from '@/test/fixtures/ads-config';

import { createAdBreakContainer } from './ad-break-container';
import { createShowAdBreak, inGameConsentOf } from './website-ad-breaks';

const REQUEST: AdBreakRequest = {
  format: 'INTERSTITIAL',
  moment: 'pre-game',
  gameSlug: 'car-racing',
  consent: UNTRACKED_CONSENT,
  childDirected: false,
  testMode: true,
};

describe('createAdBreakContainer', () => {
  it('gives the box at once when drawn, or the next one drawn', async () => {
    const container = createAdBreakContainer();
    const box = document.createElement('div');
    const waiting = container.next(1000);
    container.bind(box);
    await expect(waiting).resolves.toBe(box);
    await expect(container.next(1000)).resolves.toBe(box);
    container.bind(null);
  });

  it('gives up when no box comes in time', async () => {
    vi.useFakeTimers();
    try {
      const waiting = createAdBreakContainer().next(2000);
      vi.advanceTimersByTime(2000);
      await expect(waiting).resolves.toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('createShowAdBreak', () => {
  it('draws the test provider’s break in the overlay’s box, then answers', async () => {
    const services = createAdServices({
      providers: [],
      testMode: true,
      mediaOrigin: 'https://media.zappyo.test',
    });
    const container = createAdBreakContainer();
    const box = document.createElement('div');
    const show = createShowAdBreak(() => services, container);
    const answer = show('test', REQUEST);
    container.bind(box);
    await vi.waitFor(() => {
      expect(box.textContent).toBe('Test interstitial ad');
    });
    await expect(answer).resolves.toEqual({ outcome: 'shown', rewarded: false });
  });

  it('answers an error for a provider the page does not serve (H5 Games Ads)', async () => {
    const services = createAdServices({
      providers: [],
      testMode: false,
      mediaOrigin: 'https://media.zappyo.test',
    });
    const show = createShowAdBreak(() => services, createAdBreakContainer());
    await expect(show('h5_games_ads', REQUEST)).resolves.toMatchObject({
      outcome: 'error',
      rewarded: false,
    });
  });
});

describe('inGameConsentOf', () => {
  it('asks the test provider without tracking, and a real provider with the visitor’s consent', () => {
    expect(inGameConsentOf(testModeAdsConfig([]), NO_CONSENT)).toEqual(UNTRACKED_CONSENT);
    const real = {
      ...testModeAdsConfig([]),
      testMode: false,
      inGame: { ...testModeAdsConfig([]).inGame, provider: 'h5_games_ads' as const },
    };
    expect(inGameConsentOf(real, NO_CONSENT)).toEqual(NO_CONSENT);
    expect(inGameConsentOf(real, FULL_CONSENT)).toEqual(FULL_CONSENT);
  });
});
