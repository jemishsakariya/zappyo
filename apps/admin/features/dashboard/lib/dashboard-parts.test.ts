import { describe, expect, it } from 'vitest';

import { sampleDashboard } from '@/test/dashboard-samples';

import { barPercent, launchesText, partView, showsAnyPart } from './dashboard-parts';

describe('partView', () => {
  it('hides a part the admin may not see, and says when one could not be read', () => {
    const dashboard = sampleDashboard({
      pendingSubmissions: 3,
      queues: null,
      unavailable: ['queues'],
    });
    expect(partView(dashboard, 'pendingSubmissions')).toEqual({ state: 'ready', value: 3 });
    expect(partView(dashboard, 'queues')).toEqual({ state: 'unavailable' });
    expect(partView(dashboard, 'storage')).toEqual({ state: 'hidden' });
  });

  it('shows a zero as a value, not as hidden', () => {
    expect(partView(sampleDashboard({ pendingSubmissions: 0 }), 'pendingSubmissions')).toEqual({
      state: 'ready',
      value: 0,
    });
  });

  it('knows whether a group of parts has any card for this admin', () => {
    expect(showsAnyPart(sampleDashboard(), ['activity', 'ads'])).toBe(false);
    expect(showsAnyPart(sampleDashboard({ unavailable: ['ads'] }), ['activity', 'ads'])).toBe(true);
    expect(showsAnyPart(sampleDashboard({ pendingSubmissions: 0 }), ['pendingSubmissions'])).toBe(
      true,
    );
  });
});

describe('the small number helpers', () => {
  it('sizes a bar against the largest value, never invisibly small', () => {
    expect(barPercent(50, 100)).toBe(50);
    expect(barPercent(1, 1000)).toBe(2);
    expect(barPercent(0, 100)).toBe(0);
    expect(barPercent(0, 0)).toBe(0);
    expect(barPercent(100, 100)).toBe(100);
  });

  it('counts launches', () => {
    expect(launchesText(1)).toBe('1 launch');
    expect(launchesText(1200)).toBe('1,200 launches');
  });
});
