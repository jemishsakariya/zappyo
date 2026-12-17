import { describe, expect, it } from 'vitest';

import { presetLabel, presetOf, rangeHref, rangeOfPreset } from './dashboard-range';

describe('the dashboard range', () => {
  it('reads a known preset from the address, and the last 7 days otherwise', () => {
    expect(presetOf('28')).toBe(28);
    expect(presetOf('90')).toBe(90);
    expect(presetOf(null)).toBe(7);
    expect(presetOf('30')).toBe(7);
    expect(presetOf('-7')).toBe(7);
    expect(presetLabel(28)).toBe('Last 28 days');
  });

  it('keeps the other parameters and leaves the default out of the address', () => {
    expect(rangeHref('/', '', 28)).toBe('/?days=28');
    expect(rangeHref('/', '?days=28&x=1', 7)).toBe('/?x=1');
    expect(rangeHref('/', '?days=28', 7)).toBe('/');
    expect(rangeHref('/', '?x=1', 90)).toBe('/?x=1&days=90');
  });

  it('asks for the last days up to today, both counted, in UTC', () => {
    expect(rangeOfPreset(7, new Date('2026-12-17T23:30:00.000Z'))).toEqual({
      from: '2026-12-11',
      to: '2026-12-17',
    });
    expect(rangeOfPreset(28, new Date('2026-03-01T00:10:00.000Z'))).toEqual({
      from: '2026-02-02',
      to: '2026-03-01',
    });
    expect(rangeOfPreset(90, new Date('2026-12-17T12:00:00.000Z'))).toEqual({
      from: '2026-09-19',
      to: '2026-12-17',
    });
  });
});
