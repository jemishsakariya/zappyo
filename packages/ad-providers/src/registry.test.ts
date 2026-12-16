import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { breakRequest, freshPage, slotRequest } from './ad.test-helpers.js';
import { FULL_CONSENT } from './consent.js';
import { createTestAdProvider } from './providers/test.provider.js';
import {
  AD_BREAK_TIMEOUT_MS,
  createAdProviderRegistry,
  DISPLAY_TIMEOUT_MS,
  LOAD_TIMEOUT_MS,
  type AdOutcomeReport,
} from './registry.js';
import type { AdProviderAdapter } from './types.js';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

/** An adapter whose every call throws at once, as a broken provider script might. */
function throwingAdapter(): AdProviderAdapter {
  return {
    name: 'adsense_display',
    formats: ['DISPLAY', 'INTERSTITIAL', 'REWARDED'],
    load: () => {
      throw new Error('load broke');
    },
    fillDisplay: () => {
      throw new Error('fill broke');
    },
    showAdBreak: () => Promise.reject(new Error('break broke')),
    clear: () => {
      throw new Error('clear broke');
    },
  };
}

function setUp(adapters: readonly AdProviderAdapter[] = [createTestAdProvider()]) {
  const reports: AdOutcomeReport[] = [];
  const registry = createAdProviderRegistry({
    adapters,
    onOutcome: (report) => reports.push(report),
  });
  return { registry, reports };
}

describe('createAdProviderRegistry', () => {
  it('finds an adapter by name, and nothing for another name', () => {
    const { registry } = setUp();
    expect(registry.get('test')?.name).toBe('test');
    expect(registry.get('adsense_display')).toBeNull();
    expect(registry.get('toString')).toBeNull();
    expect(registry.names()).toEqual(['test']);
  });

  it('refuses two adapters with one name', () => {
    expect(() => setUp([createTestAdProvider(), createTestAdProvider()])).toThrow(
      'Two ad providers are named "test".',
    );
  });

  it('answers an unknown provider with a result, never a throw', async () => {
    const { registry, reports } = setUp();
    const { box } = freshPage();
    await expect(registry.fillDisplay('google_ad_manager', box, slotRequest())).resolves.toEqual({
      outcome: 'error',
      detail: 'unknown-provider',
    });
    await expect(registry.showAdBreak('google_ad_manager', breakRequest())).resolves.toEqual({
      outcome: 'error',
      rewarded: false,
      detail: 'unknown-provider',
    });
    await expect(registry.load('google_ad_manager', {}, FULL_CONSENT)).resolves.toEqual({
      outcome: 'error',
      detail: 'unknown-provider',
    });
    expect(() => registry.clear('google_ad_manager', box)).not.toThrow();
    expect(reports.map((report) => report.outcome)).toEqual(['error', 'error']);
  });

  it('answers a format the provider does not serve with an error', async () => {
    const displayOnly: AdProviderAdapter = { ...createTestAdProvider(), formats: ['DISPLAY'] };
    const noBreaks: AdProviderAdapter = {
      ...createTestAdProvider(),
      name: 'internal_promo',
      formats: ['INTERSTITIAL'],
    };
    const { registry } = setUp([displayOnly, noBreaks]);
    await expect(registry.showAdBreak('test', breakRequest())).resolves.toMatchObject({
      outcome: 'error',
      detail: 'format-not-served',
    });
    await expect(
      registry.fillDisplay('internal_promo', freshPage().box, slotRequest()),
    ).resolves.toMatchObject({ outcome: 'error', detail: 'format-not-served' });
  });

  it('turns an adapter that throws or rejects into an error result, and clears its box', async () => {
    const { registry, reports } = setUp([throwingAdapter()]);
    const { box } = freshPage();
    box.append(box.ownerDocument.createElement('ins'));
    await expect(registry.load('adsense_display', {}, FULL_CONSENT)).resolves.toEqual({
      outcome: 'error',
      detail: 'adapter-threw',
    });
    await expect(registry.fillDisplay('adsense_display', box, slotRequest())).resolves.toEqual({
      outcome: 'error',
      detail: 'adapter-threw',
    });
    expect(box.childElementCount).toBe(0);
    await expect(registry.showAdBreak('adsense_display', breakRequest())).resolves.toEqual({
      outcome: 'error',
      rewarded: false,
      detail: 'adapter-threw',
    });
    expect(reports.map((report) => report.detail)).toEqual(['adapter-threw', 'adapter-threw']);
  });

  it('resolves timeout when a provider hangs, and clears what came too late', async () => {
    const provider = createTestAdProvider({
      config: { display: 'timeout', interstitial: 'timeout' },
    });
    const { registry, reports } = setUp([provider]);
    const { box } = freshPage();
    const fill = registry.fillDisplay('test', box, slotRequest());
    const adBreak = registry.showAdBreak('test', breakRequest());
    await vi.advanceTimersByTimeAsync(DISPLAY_TIMEOUT_MS);
    await expect(fill).resolves.toEqual({ outcome: 'timeout' });
    await vi.advanceTimersByTimeAsync(AD_BREAK_TIMEOUT_MS - DISPLAY_TIMEOUT_MS);
    await expect(adBreak).resolves.toEqual({ outcome: 'timeout', rewarded: false });
    expect(reports.map((report) => [report.format, report.outcome])).toEqual([
      ['DISPLAY', 'timeout'],
      ['INTERSTITIAL', 'timeout'],
    ]);
  });

  it('gives a load that hangs a timeout', async () => {
    const hanging: AdProviderAdapter = {
      ...createTestAdProvider(),
      load: () => new Promise(() => undefined),
    };
    const { registry } = setUp([hanging]);
    const loading = registry.load('test', {}, FULL_CONSENT);
    await vi.advanceTimersByTimeAsync(LOAD_TIMEOUT_MS);
    await expect(loading).resolves.toEqual({ outcome: 'timeout' });
  });

  it('never passes a reward on for a break that was not shown', async () => {
    const generous: AdProviderAdapter = {
      ...createTestAdProvider(),
      showAdBreak: () => Promise.resolve({ outcome: 'skipped', rewarded: true }),
    };
    const { registry } = setUp([generous]);
    await expect(
      registry.showAdBreak('test', breakRequest({ format: 'REWARDED' })),
    ).resolves.toEqual({ outcome: 'skipped', rewarded: false });
  });

  it('reports every display fill and ad break once, with how long it took', async () => {
    const { registry, reports } = setUp();
    const { box } = freshPage();
    const fill = registry.fillDisplay('test', box, slotRequest({ testMode: true }));
    await vi.advanceTimersByTimeAsync(300);
    await fill;
    const adBreak = registry.showAdBreak(
      'test',
      breakRequest({ format: 'REWARDED', moment: 'pre-game' }),
    );
    await vi.advanceTimersByTimeAsync(300);
    await adBreak;
    expect(reports).toEqual([
      {
        provider: 'test',
        format: 'DISPLAY',
        placementKey: 'game_below_player',
        moment: null,
        outcome: 'filled',
        rewarded: false,
        detail: null,
        durationMs: 300,
        testMode: true,
      },
      {
        provider: 'test',
        format: 'REWARDED',
        placementKey: null,
        moment: 'pre-game',
        outcome: 'shown',
        rewarded: true,
        detail: null,
        durationMs: 300,
        testMode: false,
      },
    ]);
  });

  it('keeps going when the outcome callback throws, and still reports the error', async () => {
    const registry = createAdProviderRegistry({
      adapters: [createTestAdProvider({ config: { display: 'unfilled', delayMs: 0 } })],
      onOutcome: () => {
        throw new Error('analytics broke');
      },
    });
    const microtasks: Array<() => void> = [];
    vi.spyOn(globalThis, 'queueMicrotask').mockImplementation((callback) => {
      microtasks.push(callback);
    });
    const fill = registry.fillDisplay('test', freshPage().box, slotRequest());
    await vi.advanceTimersByTimeAsync(0);
    await expect(fill).resolves.toEqual({ outcome: 'unfilled' });
    expect(microtasks).toHaveLength(1);
    expect(() => microtasks[0]?.()).toThrow('analytics broke');
  });

  it('loads a provider through its adapter and clears through it', async () => {
    const { registry } = setUp();
    await expect(registry.load('test', { display: 'blocked' }, FULL_CONSENT)).resolves.toEqual({
      outcome: 'loaded',
    });
    const { box } = freshPage();
    const fill = registry.fillDisplay('test', box, slotRequest());
    await vi.advanceTimersByTimeAsync(300);
    await expect(fill).resolves.toEqual({ outcome: 'blocked' });
    box.append(box.ownerDocument.createElement('p'));
    registry.clear('test', box);
    expect(box.childElementCount).toBe(1);
  });
});
