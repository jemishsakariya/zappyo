import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { breakRequest, freshPage, slotRequest } from '../ad.test-helpers.js';
import { FULL_CONSENT, NO_CONSENT } from '../consent.js';
import { createAdProviderRegistry } from '../registry.js';
import { DISPLAY_OUTCOMES, type AdBreakOutcome } from '../types.js';
import {
  createTestAdProvider,
  TEST_AD_DEFAULT_DELAY_MS,
  TestProviderConfigSchema,
} from './test.provider.js';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('the test provider', () => {
  it('draws a labelled test box after its delay', async () => {
    const provider = createTestAdProvider();
    const { box } = freshPage();
    const fill = provider.fillDisplay(box, slotRequest());
    await vi.advanceTimersByTimeAsync(TEST_AD_DEFAULT_DELAY_MS - 1);
    expect(box.childElementCount).toBe(0);
    await vi.advanceTimersByTimeAsync(1);
    await expect(fill).resolves.toEqual({ outcome: 'filled' });
    const drawn = box.querySelector('[data-test-ad="display"]');
    expect(drawn?.getAttribute('aria-label')).toBe('Test ad · game_below_player · 728×90');
    expect(drawn?.textContent).toBe('Test ad · game_below_player · 728×90');
    provider.clear(box);
    expect(box.childElementCount).toBe(0);
  });

  it.each(DISPLAY_OUTCOMES.filter((outcome) => outcome !== 'filled' && outcome !== 'timeout'))(
    'answers a display slot with %s when told to, and draws nothing',
    async (outcome) => {
      const registry = createAdProviderRegistry({
        adapters: [createTestAdProvider({ config: { display: outcome } })],
      });
      const { box } = freshPage();
      const fill = registry.fillDisplay('test', box, slotRequest());
      await vi.advanceTimersByTimeAsync(TEST_AD_DEFAULT_DELAY_MS);
      await expect(fill).resolves.toEqual({ outcome });
      expect(box.childElementCount).toBe(0);
    },
  );

  it('hangs when told timeout, so the caller’s time limit answers', async () => {
    const registry = createAdProviderRegistry({
      adapters: [createTestAdProvider({ config: { display: 'timeout' } })],
      displayTimeoutMs: 1_000,
    });
    const fill = registry.fillDisplay('test', freshPage().box, slotRequest());
    await vi.advanceTimersByTimeAsync(1_000);
    await expect(fill).resolves.toEqual({ outcome: 'timeout' });
  });

  it.each<[AdBreakOutcome, boolean]>([
    ['shown', true],
    ['skipped', false],
    ['unfilled', false],
    ['blocked', false],
    ['error', false],
  ])('answers a rewarded break told %s, rewarded only when shown', async (outcome, rewarded) => {
    const provider = createTestAdProvider({ config: { rewarded: outcome, delayMs: 100 } });
    const adBreak = provider.showAdBreak?.(breakRequest({ format: 'REWARDED' }));
    await vi.advanceTimersByTimeAsync(100);
    await expect(adBreak).resolves.toEqual({ outcome, rewarded });
  });

  it('never rewards an interstitial', async () => {
    const provider = createTestAdProvider({ config: { delayMs: 0 } });
    const adBreak = provider.showAdBreak?.(breakRequest());
    await vi.advanceTimersByTimeAsync(0);
    await expect(adBreak).resolves.toEqual({ outcome: 'shown', rewarded: false });
  });

  it('draws its break in the host’s container while it runs', async () => {
    const provider = createTestAdProvider({ config: { delayMs: 200 } });
    const { box } = freshPage();
    const adBreak = provider.showAdBreak?.(breakRequest({ container: box }));
    await vi.advanceTimersByTimeAsync(0);
    expect(box.querySelector('[data-test-ad="break"]')?.textContent).toBe('Test interstitial ad');
    await vi.advanceTimersByTimeAsync(200);
    await adBreak;
    expect(box.childElementCount).toBe(0);
  });

  it('answers no_consent without consent for ads', async () => {
    const provider = createTestAdProvider();
    await expect(
      provider.fillDisplay(freshPage().box, slotRequest({ consent: NO_CONSENT })),
    ).resolves.toEqual({ outcome: 'no_consent' });
    await expect(provider.showAdBreak?.(breakRequest({ consent: NO_CONSENT }))).resolves.toEqual({
      outcome: 'no_consent',
      rewarded: false,
    });
  });

  it('takes its answers from its configuration or from setOutcomes', async () => {
    const provider = createTestAdProvider();
    await expect(
      provider.load({ interstitial: 'skipped', delayMs: 0 }, FULL_CONSENT),
    ).resolves.toEqual({ outcome: 'loaded' });
    expect(provider.getOutcomes()).toEqual({
      display: 'filled',
      interstitial: 'skipped',
      rewarded: 'shown',
      delayMs: 0,
    });
    provider.setOutcomes({ interstitial: 'blocked' });
    const adBreak = provider.showAdBreak?.(breakRequest());
    await vi.advanceTimersByTimeAsync(0);
    await expect(adBreak).resolves.toEqual({ outcome: 'blocked', rewarded: false });
    await expect(provider.load(undefined, FULL_CONSENT)).resolves.toEqual({ outcome: 'loaded' });
    expect(provider.getOutcomes().interstitial).toBe('blocked');
  });

  it('rejects an invalid configuration with its schema and keeps its answers', async () => {
    const provider = createTestAdProvider();
    await expect(provider.load({ display: 'maybe' }, FULL_CONSENT)).resolves.toEqual({
      outcome: 'error',
      detail: 'invalid-config',
    });
    expect(TestProviderConfigSchema.safeParse({ delayMs: -1 }).success).toBe(false);
    expect(TestProviderConfigSchema.safeParse({ delayMs: 60_000 }).success).toBe(false);
    expect(TestProviderConfigSchema.safeParse({ script: 'alert(1)' }).success).toBe(false);
    expect(provider.getOutcomes().display).toBe('filled');
    expect(() => provider.setOutcomes({ delayMs: -5 })).toThrow();
  });
});
