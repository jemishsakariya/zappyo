import { describe, expect, it } from 'vitest';

import { sampleReadyReport } from '@/test/ads-samples';

import { lastDays, metricText, moneyText, percentText, rangeProblem } from './report-format';

describe('the report numbers', () => {
  it('shows the provider’s numbers, and a dash where it sent none', () => {
    const { totals } = sampleReadyReport();
    expect(metricText(totals, 'impressions', 'EUR')).toBe('1,500');
    expect(metricText(totals, 'estimatedEarningsMicros', 'EUR')).toBe('€4.50');
    expect(metricText(totals, 'fillRate', 'EUR')).toBe('75.0%');
    expect(metricText({ ...totals, cpmMicros: null }, 'cpmMicros', 'EUR')).toBe('—');
    expect(moneyText(1_234_567, null)).toBe('1.23');
    expect(percentText(null)).toBe('—');
  });

  it('asks for the last 28 days, and refuses a range the API would refuse', () => {
    expect(lastDays(new Date('2026-12-16T12:00:00.000Z'), 28, 'date')).toEqual({
      from: '2026-11-19',
      to: '2026-12-16',
      breakdown: 'date',
    });
    expect(rangeProblem('2026-12-16', '2026-12-01')).toBe('The start must not be after the end.');
    expect(rangeProblem('2025-01-01', '2026-12-01')).toBe('Choose at most 366 days.');
    expect(rangeProblem('', '2026-12-01')).toBe('Choose both dates.');
    expect(rangeProblem('2026-12-01', '2026-12-01')).toBeNull();
  });
});
