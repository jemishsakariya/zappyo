import { describe, expect, it } from 'vitest';

import { sampleReadyReport } from '@/test/ads-samples';

import { metricText, moneyText, percentText } from './report-format';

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
});
