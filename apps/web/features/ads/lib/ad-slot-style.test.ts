import { describe, expect, it } from 'vitest';

import { AD_BOX_CLASS, adSlotDeviceClass, adSlotStyle } from './ad-slot-style';
import { readTestAdOutcomes, TEST_AD_OUTCOMES_COOKIE } from './test-ad-outcomes';

describe('adSlotStyle', () => {
  it('gives the desktop and phone sizes as CSS variables in pixels', () => {
    expect(
      adSlotStyle({ desktop: { width: 970, height: 90 }, phone: { width: 300, height: 250 } }),
    ).toEqual({
      '--ad-w': '970px',
      '--ad-h': '90px',
      '--ad-w-phone': '300px',
      '--ad-h-phone': '250px',
    });
  });

  it('sizes the box from the variables, the phone size below the tablet breakpoint', () => {
    expect(AD_BOX_CLASS.split(' ')).toEqual(
      expect.arrayContaining([
        'max-w-(--ad-w-phone)',
        'h-(--ad-h-phone)',
        'tablet:max-w-(--ad-w)',
        'tablet:h-(--ad-h)',
      ]),
    );
  });
});

describe('adSlotDeviceClass', () => {
  it('shows the slot only on the placement’s devices', () => {
    expect(adSlotDeviceClass(['DESKTOP', 'PHONE'])).toBe('flex');
    expect(adSlotDeviceClass(['DESKTOP'])).toBe('hidden tablet:flex');
    expect(adSlotDeviceClass(['PHONE'])).toBe('flex tablet:hidden');
  });
});

describe('readTestAdOutcomes', () => {
  const cookie = (value: unknown): string =>
    `theme=dark; ${TEST_AD_OUTCOMES_COOKIE}=${encodeURIComponent(JSON.stringify(value))}`;

  it('reads the outcomes a browser test asked for', () => {
    expect(readTestAdOutcomes(cookie({ display: 'unfilled', delayMs: 0 }))).toMatchObject({
      display: 'unfilled',
      delayMs: 0,
    });
  });

  it('reads nothing without the cookie, or from a bad one', () => {
    expect(readTestAdOutcomes('theme=dark')).toBeNull();
    expect(readTestAdOutcomes(cookie({ display: 'everything' }))).toBeNull();
    expect(readTestAdOutcomes(`${TEST_AD_OUTCOMES_COOKIE}=%7Bnot-json`)).toBeNull();
  });
});
