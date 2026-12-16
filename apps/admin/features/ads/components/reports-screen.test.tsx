import { screen, waitFor, within } from '@testing-library/react';
import type { AdReport } from '@zappyo/validation';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { renderInPanel } from '@/test/admin-users-samples';
import { sampleReadyReport, sampleWaitingReport } from '@/test/ads-samples';

import type { AdReportParams } from '../api/ads.api';

import { AdReportsScreen } from './reports-screen';

const api = vi.hoisted(() => ({
  getAdReport: vi.fn<(params: AdReportParams) => Promise<AdReport>>(),
}));
vi.mock('../api/ads.api', () => api);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-16T12:00:00.000Z'));
  api.getAdReport.mockReset().mockResolvedValue(sampleWaitingReport());
});

afterEach(() => {
  vi.useRealTimers();
});

describe('the ad reports', () => {
  it('says honestly that no provider reports yet, with no number at all', async () => {
    renderInPanel(<AdReportsScreen />, { permissions: ['ads.view'] });
    expect(
      await screen.findByText(
        'Revenue reports appear here after the ad provider approves the site and reporting is connected.',
      ),
    ).toBeDefined();
    expect(api.getAdReport).toHaveBeenCalledWith(
      { from: '2026-11-19', to: '2026-12-16', breakdown: 'date' },
      expect.anything(),
    );
    expect(screen.queryByText('Totals')).toBeNull();
    expect(screen.queryByText(/^0$/)).toBeNull();
    expect(screen.queryByTestId('reported-by')).toBeNull();
  });

  it('names the provider each number came from', async () => {
    api.getAdReport.mockResolvedValue(sampleReadyReport());
    renderInPanel(<AdReportsScreen />, { permissions: ['ads.view'] });
    expect((await screen.findByTestId('reported-by')).textContent).toBe(
      'Reported by AdSense display',
    );
    const totals = screen.getByRole('region', { name: 'Totals' });
    expect(within(totals).getByText('€4.50')).toBeDefined();
    expect(within(totals).getByText('75.0%')).toBeDefined();
    const table = screen.getByRole('table', { name: 'Report by day' });
    expect(within(table).getByRole('rowheader', { name: '2026-12-15' })).toBeDefined();
  });

  it('asks again with a new breakdown, and keeps a broken range from being asked for', async () => {
    const user = renderInPanel(<AdReportsScreen />, { permissions: ['ads.view'] });
    await screen.findByText(/Revenue reports appear here/);
    await user.selectOptions(screen.getByRole('combobox', { name: 'Split by' }), 'placement');
    await waitFor(() => {
      expect(api.getAdReport).toHaveBeenLastCalledWith(
        { from: '2026-11-19', to: '2026-12-16', breakdown: 'placement' },
        expect.anything(),
      );
    });
    const calls = api.getAdReport.mock.calls.length;
    await user.clear(screen.getByLabelText('From'));
    await user.type(screen.getByLabelText('From'), '2026-12-20');
    expect(await screen.findByText('The start must not be after the end.')).toBeDefined();
    expect(api.getAdReport.mock.calls.length).toBe(calls);
  });
});
