import { screen, waitFor, within } from '@testing-library/react';
import type { AdsOverview, AdsStatus, AdsSwitchBody } from '@zappyo/validation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { currentToasts, toast } from '@/components/feedback/toast-store';
import { renderInPanel } from '@/test/admin-users-samples';
import { sampleAdsOverview, sampleAdsStatus } from '@/test/ads-samples';

import { AdsOverviewScreen } from './ads-overview-screen';
import { AdsStatusChips } from './ads-status-chips';

const api = vi.hoisted(() => ({
  getAdsOverview: vi.fn<() => Promise<AdsOverview>>(),
  getAdsStatus: vi.fn<() => Promise<AdsStatus>>(),
  setAdsSwitch: vi.fn<(body: AdsSwitchBody) => Promise<AdsStatus>>(),
}));
vi.mock('../api/ads.api', () => api);

beforeEach(() => {
  toast.clear();
  api.getAdsOverview.mockReset().mockResolvedValue(sampleAdsOverview());
  api.getAdsStatus.mockReset().mockResolvedValue(sampleAdsStatus());
  api.setAdsSwitch
    .mockReset()
    .mockImplementation((body) =>
      Promise.resolve(sampleAdsStatus({ adsEnabled: body.adsEnabled, offReason: body.reason })),
    );
});

describe('the advertising overview', () => {
  it('shows the switch, test mode, consent tool, placements and providers', async () => {
    renderInPanel(<AdsOverviewScreen />, { permissions: ['ads.view', 'ads.manage'] });
    expect(await screen.findByText('2 of 6 on')).toBeDefined();
    expect(screen.getByText('No consent tool yet')).toBeDefined();
    expect(screen.getAllByText(/^Needs approval/)).toHaveLength(2);
    expect(screen.getByRole('heading', { name: 'Emergency switch' })).toBeDefined();
  });

  it('hides the emergency switch from an admin who may only look', async () => {
    renderInPanel(<AdsOverviewScreen />, { permissions: ['ads.view'] });
    await screen.findByText('2 of 6 on');
    expect(screen.queryByRole('heading', { name: 'Emergency switch' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Turn all ads off/ })).toBeNull();
  });

  it('turns every ad off only with the typed word and a reason', async () => {
    const user = renderInPanel(<AdsOverviewScreen />, { permissions: ['ads.view', 'ads.manage'] });
    await user.click(await screen.findByRole('button', { name: 'Turn all ads off' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Turn all ads off?' });
    const confirm = within(dialog).getByRole('button', { name: 'Turn all ads off' });

    await user.type(within(dialog).getByLabelText('Type "ADS OFF" to confirm'), 'ADS OFF');
    expect(confirm.hasAttribute('disabled')).toBe(true);
    await user.type(within(dialog).getByLabelText('Reason (required)'), 'No');
    expect(confirm.hasAttribute('disabled')).toBe(true);
    await user.type(within(dialog).getByLabelText('Reason (required)'), 't approved yet');
    expect(confirm.hasAttribute('disabled')).toBe(false);
    await user.click(confirm);

    await waitFor(() => {
      expect(api.setAdsSwitch).toHaveBeenCalledWith({
        adsEnabled: false,
        reason: 'Not approved yet',
      });
    });
    await waitFor(() => {
      expect(currentToasts().map((item) => item.message)).toContain(
        'Every ad is off. The website updates within a few seconds.',
      );
    });
  });

  it('asks for a reason, but no typed word, to turn ads back on', async () => {
    api.getAdsOverview.mockResolvedValue(
      sampleAdsOverview({ status: sampleAdsStatus({ adsEnabled: false, offReason: 'Check' }) }),
    );
    const user = renderInPanel(<AdsOverviewScreen />, { permissions: ['ads.view', 'ads.manage'] });
    await user.click(await screen.findByRole('button', { name: 'Turn ads back on' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Turn ads back on?' });
    expect(within(dialog).queryByLabelText(/to confirm/)).toBeNull();
    const confirm = within(dialog).getByRole('button', { name: 'Turn ads back on' });
    expect(confirm.hasAttribute('disabled')).toBe(true);
    await user.type(within(dialog).getByLabelText('Reason (required)'), 'Approved');
    await user.click(confirm);
    await waitFor(() => {
      expect(api.setAdsSwitch).toHaveBeenCalledWith({ adsEnabled: true, reason: 'Approved' });
    });
  });
});

describe('the top-bar ad chips', () => {
  it('show nothing while ads run normally', async () => {
    renderInPanel(<AdsStatusChips />, { permissions: ['dashboard.view'] });
    await waitFor(() => {
      expect(api.getAdsStatus).toHaveBeenCalled();
    });
    expect(screen.queryByRole('list', { name: 'Site status' })).toBeNull();
  });

  it('show Ads off and Test mode to every admin, as links only for those who may open them', async () => {
    api.getAdsStatus.mockResolvedValue(
      sampleAdsStatus({ adsEnabled: false, testMode: true, offReason: 'Policy check' }),
    );
    renderInPanel(<AdsStatusChips />, { permissions: ['dashboard.view'] });
    const chips = await screen.findByRole('list', { name: 'Site status' });
    expect(within(chips).getByText('Ads off')).toBeDefined();
    expect(within(chips).getByText('Test mode')).toBeDefined();
    expect(within(chips).queryAllByRole('link')).toHaveLength(0);
  });

  it('link to the overview and the ad rules for an Advertising Manager', async () => {
    api.getAdsStatus.mockResolvedValue(sampleAdsStatus({ adsEnabled: false, testMode: true }));
    renderInPanel(<AdsStatusChips />, { permissions: ['ads.view', 'ads.manage'] });
    const chips = await screen.findByRole('list', { name: 'Site status' });
    expect(
      within(chips)
        .getByRole('link', { name: /Ads off/ })
        .getAttribute('href'),
    ).toBe('/ads');
    expect(
      within(chips)
        .getByRole('link', { name: /Test mode/ })
        .getAttribute('href'),
    ).toBe('/ads/settings');
  });
});
