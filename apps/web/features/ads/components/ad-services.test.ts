import { afterEach, describe, expect, it, vi } from 'vitest';

import { FULL_CONSENT, NO_CONSENT } from '@zappyo/ad-providers';

import { TEST_AD_OUTCOMES_COOKIE } from '../lib/test-ad-outcomes';
import { createAdServices } from './ad-services';

afterEach(() => {
  document.cookie = `${TEST_AD_OUTCOMES_COOKIE}=; max-age=0; path=/`;
});

describe('createAdServices', () => {
  it('holds the test, house and AdSense providers, and not H5 Games Ads (it runs in the game)', () => {
    const { registry } = createAdServices({
      providers: [],
      testMode: true,
      mediaOrigin: 'https://media.zappyo.test',
    });
    expect(registry.names()).toEqual(
      expect.arrayContaining(['test', 'internal_promo', 'adsense_display']),
    );
    expect(registry.get('h5_games_ads')).toBeNull();
  });

  it('loads a provider once, but tries again after a load refused for consent', async () => {
    const services = createAdServices({
      providers: [
        { key: 'adsense_display', publisherId: 'ca-pub-1234567890123456', adChannelId: null },
      ],
      testMode: false,
      mediaOrigin: 'https://media.zappyo.test',
    });
    await expect(services.load('adsense_display', NO_CONSENT)).resolves.toEqual({
      outcome: 'no_consent',
    });
    expect(document.head.querySelectorAll('script')).toHaveLength(0);
    void services.load('adsense_display', FULL_CONSENT);
    void services.load('adsense_display', FULL_CONSENT);
    await vi.waitFor(() => {
      expect(document.head.querySelectorAll('script[src*="googlesyndication"]')).toHaveLength(1);
    });
    await Promise.resolve();
    expect(document.head.querySelectorAll('script[src*="googlesyndication"]')).toHaveLength(1);
  });

  it('gives the test provider the outcomes of its cookie, in test mode only', async () => {
    document.cookie = `${TEST_AD_OUTCOMES_COOKIE}=${encodeURIComponent('{"display":"blocked","delayMs":0}')}; path=/`;
    const services = createAdServices({
      providers: [],
      testMode: true,
      mediaOrigin: 'https://media.zappyo.test',
    });
    await services.load('test', FULL_CONSENT);
    const box = document.createElement('div');
    const result = await services.registry.fillDisplay('test', box, {
      placementKey: 'home_leaderboard',
      width: 728,
      height: 90,
      unitId: null,
      campaigns: [],
      now: new Date(),
      consent: FULL_CONSENT,
      childDirected: false,
      testMode: true,
    });
    expect(result.outcome).toBe('blocked');
  });
});
