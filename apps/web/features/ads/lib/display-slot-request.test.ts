import { describe, expect, it } from 'vitest';

import {
  allowsPersonalisedAds,
  createAdsenseDisplayProvider,
  FULL_CONSENT,
} from '@zappyo/ad-providers';

import type { AdSlotFill } from './ad-slot-decision';
import { displaySlotRequestOf } from './display-slot-request';

const NOW = new Date('2026-12-16T12:00:00.000Z');

const FILL: AdSlotFill = {
  placementKey: 'game_below_player',
  provider: 'adsense_display',
  unitId: '1234567890',
  campaign: null,
  sizes: { desktop: { width: 728, height: 90 }, phone: { width: 320, height: 100 } },
  devices: ['DESKTOP', 'PHONE'],
  isChildDirected: false,
  isTestMode: false,
};

describe('displaySlotRequestOf', () => {
  it('builds the provider request from the decision and the box drawn on this device', () => {
    expect(
      displaySlotRequestOf(FILL, { width: 320, height: 100, consent: FULL_CONSENT, now: NOW }),
    ).toEqual({
      placementKey: 'game_below_player',
      width: 320,
      height: 100,
      unitId: '1234567890',
      campaigns: [],
      now: NOW,
      consent: FULL_CONSENT,
      childDirected: false,
      testMode: false,
    });
  });

  it('carries the child-directed flag, so consent "all allowed" never makes ads personalised', () => {
    const request = displaySlotRequestOf(
      { ...FILL, isChildDirected: true },
      { width: 728, height: 90, consent: FULL_CONSENT, now: NOW },
    );
    expect(request.childDirected).toBe(true);
    expect(allowsPersonalisedAds(request)).toBe(false);
  });

  it('reaches the AdSense request as non-personalised and tagged for child treatment', async () => {
    const provider = createAdsenseDisplayProvider();
    const loading = provider.load({ publisherId: 'ca-pub-1234567890123456' }, FULL_CONSENT);
    document.querySelector('script[src*="adsbygoogle"]')?.dispatchEvent(new Event('load'));
    await loading;
    const box = document.createElement('div');
    document.body.append(box);
    const request = displaySlotRequestOf(
      { ...FILL, isChildDirected: true },
      { width: 728, height: 90, consent: FULL_CONSENT, now: NOW },
    );
    void provider.fillDisplay(box, request);
    await Promise.resolve();
    expect(
      Reflect.get(Object(Reflect.get(window, 'adsbygoogle')), 'requestNonPersonalizedAds'),
    ).toBe(1);
    expect(box.querySelector('ins')?.getAttribute('data-tag-for-age-treatment')).toBe('1');
  });

  it('passes the chosen campaign on to the internal promo provider', () => {
    const campaign = {
      id: 'promo-1',
      kind: 'PROMO' as const,
      imageUrl: 'https://media.zappyo.test/promo.webp',
      imageWidth: 728,
      imageHeight: 90,
      altText: 'Promo',
      targetUrl: '/new',
      startsAt: '2026-12-01T00:00:00.000Z',
      endsAt: null,
      priority: 0,
    };
    const request = displaySlotRequestOf(
      { ...FILL, provider: 'internal_promo', unitId: null, campaign },
      { width: 728, height: 90, consent: FULL_CONSENT, now: NOW },
    );
    expect(request.campaigns).toEqual([campaign]);
  });
});
