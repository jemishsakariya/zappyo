import { describe, expect, it } from 'vitest';

import type { AdOutcomeReport } from '@zappyo/ad-providers';
import { AdSlotRenderedEventSchema } from '@zappyo/validation';

import { adSlotEventOf } from './ad-slot-event';

function report(overrides: Partial<AdOutcomeReport> = {}): AdOutcomeReport {
  return {
    provider: 'adsense_display',
    format: 'DISPLAY',
    placementKey: 'home_top',
    moment: null,
    outcome: 'filled',
    rewarded: false,
    detail: null,
    durationMs: 120,
    testMode: false,
    ...overrides,
  };
}

describe('adSlotEventOf', () => {
  it('counts a display slot that filled, and one that did not', () => {
    const filled = adSlotEventOf(report());
    const empty = adSlotEventOf(report({ outcome: 'unfilled' }));
    expect(filled).toEqual({ placementKey: 'home_top', filled: true });
    expect(empty).toEqual({ placementKey: 'home_top', filled: false });
    for (const properties of [filled, empty]) {
      expect(
        AdSlotRenderedEventSchema.safeParse({
          name: 'ad_slot_rendered',
          occurredAt: '2026-12-17T10:00:00.000Z',
          properties,
        }).success,
      ).toBe(true);
    }
  });

  it('sends nothing for an ad break or in test mode', () => {
    expect(
      adSlotEventOf(
        report({
          format: 'INTERSTITIAL',
          placementKey: null,
          moment: 'pre-game',
          outcome: 'shown',
        }),
      ),
    ).toBeNull();
    expect(adSlotEventOf(report({ testMode: true }))).toBeNull();
  });
});
