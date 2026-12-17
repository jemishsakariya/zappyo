import { afterEach, describe, expect, it } from 'vitest';

import { AnalyticsTabIdSchema } from '@zappyo/validation';

import { newTabId, readPrivacySignals, refusesTracking, tabIdFor } from './tab-identity';

const NO_SIGNALS = { doNotTrack: null, globalPrivacyControl: false };

const ADDED = ['doNotTrack', 'globalPrivacyControl'];

/** jsdom's navigator, with the signals a browser would give. */
function navigatorWith(properties: Record<string, unknown>): Navigator {
  for (const [name, value] of Object.entries(properties)) {
    Object.defineProperty(navigator, name, { value, configurable: true });
  }
  return navigator;
}

afterEach(() => {
  for (const name of ADDED) {
    Reflect.deleteProperty(navigator, name);
  }
});

describe('tab identity', () => {
  it('makes a random id of 22 URL-safe characters that the batch schema accepts', () => {
    const first = newTabId();
    const second = newTabId();
    expect(first).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(AnalyticsTabIdSchema.parse(first)).toBe(first);
    expect(second).not.toBe(first);
    expect(newTabId((bytes) => bytes.fill(255))).toBe('_____________________w');
  });

  it('gives no id under Do Not Track or Global Privacy Control', () => {
    expect(tabIdFor({ doNotTrack: '1', globalPrivacyControl: false })).toBeNull();
    expect(tabIdFor({ doNotTrack: 'yes', globalPrivacyControl: false })).toBeNull();
    expect(tabIdFor({ doNotTrack: null, globalPrivacyControl: true })).toBeNull();
    expect(tabIdFor({ doNotTrack: '0', globalPrivacyControl: false }, () => 'id')).toBe('id');
    expect(tabIdFor(NO_SIGNALS, () => 'id')).toBe('id');
    expect(refusesTracking(NO_SIGNALS)).toBe(false);
  });

  it('reads the signals a browser has, and none it lacks', () => {
    expect(
      readPrivacySignals(navigatorWith({ doNotTrack: '1', globalPrivacyControl: true }), window),
    ).toEqual({
      doNotTrack: '1',
      globalPrivacyControl: true,
    });
    expect(
      readPrivacySignals(
        navigatorWith({ doNotTrack: null, globalPrivacyControl: undefined }),
        window,
      ),
    ).toEqual(NO_SIGNALS);
  });
});
