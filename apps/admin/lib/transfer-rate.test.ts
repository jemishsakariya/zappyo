import { describe, expect, it } from 'vitest';

import {
  bytesPerSecond,
  RATE_WINDOW_MS,
  recentSamples,
  speedText,
  timeLeftText,
} from './transfer-rate';

describe('recentSamples', () => {
  it('keeps the samples inside the window before the latest one', () => {
    const samples = [
      { at: 0, sentBytes: 0 },
      { at: 999, sentBytes: 10 },
      { at: 1_000, sentBytes: 20 },
      { at: 1_000 + RATE_WINDOW_MS, sentBytes: 30 },
    ];
    expect(recentSamples(samples)).toEqual(samples.slice(2));
    expect(recentSamples(samples, 10_000)).toEqual(samples);
    expect(recentSamples([])).toEqual([]);
    expect(RATE_WINDOW_MS).toBe(5_000);
  });
});

describe('bytesPerSecond', () => {
  it('measures over the samples once they span a second', () => {
    expect(
      bytesPerSecond([
        { at: 0, sentBytes: 100 },
        { at: 2_000, sentBytes: 4_100 },
      ]),
    ).toBe(2_000);
    expect(
      bytesPerSecond([
        { at: 0, sentBytes: 0 },
        { at: 1_000, sentBytes: 500 },
      ]),
    ).toBe(500);
  });

  it('has nothing to say under a second, with no samples, or when nothing moved', () => {
    expect(bytesPerSecond([])).toBeNull();
    expect(
      bytesPerSecond([
        { at: 0, sentBytes: 0 },
        { at: 999, sentBytes: 500 },
      ]),
    ).toBeNull();
    expect(
      bytesPerSecond([
        { at: 0, sentBytes: 500 },
        { at: 2_000, sentBytes: 500 },
      ]),
    ).toBeNull();
    // A failed try reports fewer bytes than before.
    expect(
      bytesPerSecond([
        { at: 0, sentBytes: 500 },
        { at: 2_000, sentBytes: 100 },
      ]),
    ).toBeNull();
  });
});

describe('speedText', () => {
  it('writes the speed in the file size units', () => {
    expect(speedText(2 * 1024 * 1024)).toBe('2 MB/s');
    expect(speedText(1536.4)).toBe('1.5 KB/s');
  });
});

describe('timeLeftText', () => {
  it.each([
    [0, 'about 1 second left'],
    [1, 'about 1 second left'],
    [59, 'about 59 seconds left'],
    [60, 'about 1 minute left'],
    [89, 'about 1 minute left'],
    [90, 'about 2 minutes left'],
    [3_569, 'about 59 minutes left'],
    [3_570, 'about 1 hour left'],
    [7_200, 'about 2 hours left'],
  ])('%i seconds of bytes left reads “%s”', (seconds, text) => {
    expect(timeLeftText(seconds * 1_000, 1_000)).toBe(text);
  });

  it('rounds the seconds up', () => {
    expect(timeLeftText(1_500, 1_000)).toBe('about 2 seconds left');
  });
});
