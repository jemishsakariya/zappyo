import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import type {
  AdminAdCampaign,
  AdminAdPlacement,
  CreateAdCampaignBody,
  ListAdCampaignsQuery,
  MediaAssetSummary,
  UpdateAdCampaignBody,
} from '@zappyo/validation';
import type { JSX } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { toast } from '@/components/feedback/toast-store';
import type { MediaFieldProps } from '@/components/pickers/media-picker';
import type { ListResult } from '@/services/api-client';
import { renderInPanel } from '@/test/admin-users-samples';
import { AD_IDS, sampleAdCampaign, sampleAdPlacements } from '@/test/ads-samples';
import { memoryRouter } from '@/test/memory-router';

import { AdCampaignsScreen } from './campaigns-screen';

const api = vi.hoisted(() => ({
  listAdCampaigns: vi.fn<(params: ListAdCampaignsQuery) => Promise<ListResult<AdminAdCampaign>>>(),
  listActiveAdCampaigns: vi.fn<() => Promise<AdminAdCampaign[]>>(),
  listAdPlacements: vi.fn<() => Promise<AdminAdPlacement[]>>(),
  createAdCampaign: vi.fn<(body: CreateAdCampaignBody) => Promise<AdminAdCampaign>>(),
  updateAdCampaign:
    vi.fn<(campaignId: string, body: UpdateAdCampaignBody) => Promise<AdminAdCampaign>>(),
  deleteAdCampaign: vi.fn<(campaignId: string) => Promise<void>>(),
}));
vi.mock('../api/ads.api', () => api);
vi.mock('next/navigation', () => import('@/test/memory-router'));

const PICKED: MediaAssetSummary = {
  id: '01900000-0000-7000-8000-00000000e002',
  kind: 'IMAGE',
  status: 'READY',
  url: 'https://assets.example.test/media/e2/728.webp',
  width: 728,
  height: 90,
  altText: 'A sponsor banner',
};

// The real picker is tested on its own; here a plain stand-in holds the value.
vi.mock('@/components/pickers/media-picker', () => ({
  MediaField: ({ label, value, onChange }: MediaFieldProps): JSX.Element => (
    <div role="group" aria-label={label}>
      <span>{value === null ? 'No file' : value.altText}</span>
      <button
        type="button"
        onClick={() => {
          onChange(PICKED);
        }}
      >
        Choose {label}
      </button>
    </div>
  ),
}));

beforeEach(() => {
  // Only the clock is fixed: the campaigns' status follows their dates.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-16T12:00:00.000Z'));
  toast.clear();
  memoryRouter.reset('/ads/campaigns');
  const campaigns = [
    sampleAdCampaign(),
    sampleAdCampaign({
      id: AD_IDS.otherCampaign,
      name: 'Autumn games',
      startsAt: '2026-10-01T00:00:00.000Z',
      endsAt: '2026-11-01T00:00:00.000Z',
      status: 'RUNNING',
    }),
  ];
  api.listAdCampaigns.mockReset().mockImplementation((params) => {
    const data = campaigns.filter(
      (campaign) => params.status === undefined || campaign.status === params.status,
    );
    return Promise.resolve({
      data,
      meta: { page: params.page, pageSize: params.pageSize, total: data.length, totalPages: 1 },
    });
  });
  api.listActiveAdCampaigns.mockReset().mockResolvedValue([campaigns[0] ?? sampleAdCampaign()]);
  api.listAdPlacements.mockReset().mockResolvedValue(sampleAdPlacements());
  api.createAdCampaign.mockReset().mockResolvedValue(sampleAdCampaign());
  api.updateAdCampaign.mockReset().mockResolvedValue(sampleAdCampaign());
  api.deleteAdCampaign.mockReset().mockResolvedValue(undefined);
});

afterEach(() => {
  vi.useRealTimers();
});

function renderScreen(): ReturnType<typeof renderInPanel> {
  return renderInPanel(<AdCampaignsScreen />, {
    permissions: ['ads.view', 'ads.manage', 'media.manage'],
  });
}

const warnings = (dialog: HTMLElement) => within(dialog).queryByRole('list', { name: 'Warnings' });

describe('the campaigns', () => {
  it('asks the API for a page, newest start first, and for the status chosen', async () => {
    const user = renderScreen();
    await screen.findByRole('button', { name: 'Winter games' });
    expect(api.listAdCampaigns).toHaveBeenCalledWith(
      { page: 1, pageSize: 24, sort: '-startsAt' },
      expect.anything(),
    );
    await user.selectOptions(screen.getByRole('combobox', { name: 'Status' }), 'SCHEDULED');
    await waitFor(() => {
      expect(api.listAdCampaigns).toHaveBeenLastCalledWith(
        { page: 1, pageSize: 24, sort: '-startsAt', status: 'SCHEDULED' },
        expect.anything(),
      );
    });
  });

  it('works out each status from the dates now, not from when the list was read', async () => {
    renderScreen();
    await screen.findByRole('button', { name: 'Winter games' });
    expect(
      within(screen.getByRole('row', { name: /Winter games/ })).getByText('Running'),
    ).toBeDefined();
    // The API said running, but its end has passed.
    expect(
      within(screen.getByRole('row', { name: /Autumn games/ })).getByText('Ended'),
    ).toBeDefined();
  });

  it('asks for an end after the start', async () => {
    const user = renderScreen();
    await user.click(await screen.findByRole('button', { name: 'Winter games' }));
    const dialog = await screen.findByRole('dialog', { name: 'Campaign: Winter games' });
    fireEvent.change(within(dialog).getByLabelText(/^Ends/), {
      target: { value: '2020-01-02T10:30' },
    });
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await within(dialog).findByText('The end must be after the start.')).toBeDefined();
    expect(api.updateAdCampaign).not.toHaveBeenCalled();
  });

  it('warns about a campaign running in the same placement, naming the rule that decides', async () => {
    const user = renderScreen();
    await user.click(await screen.findByRole('button', { name: 'New campaign' }));
    const dialog = await screen.findByRole('dialog', { name: 'New campaign' });
    expect(warnings(dialog)).toBeNull();

    await user.click(within(dialog).getByRole('checkbox', { name: 'Homepage leaderboard' }));
    expect(warnings(dialog)?.textContent).toBe(
      '“Winter games” also runs on Homepage leaderboard at the same time. The one with the higher priority shows: “Winter games” (priority 10).',
    );
    const priority = within(dialog).getByRole('spinbutton', { name: /^Priority/ });
    await user.clear(priority);
    await user.type(priority, '10');
    expect(warnings(dialog)?.textContent).toContain('Both have priority 10');

    // A placement our own promotions do not fill is named too.
    await user.click(within(dialog).getByRole('checkbox', { name: 'Below the player' }));
    expect(warnings(dialog)?.textContent).toContain(
      'Below the player is not filled by our own promotions',
    );
  });

  it('adds a campaign with its image by id and a path on this site', async () => {
    const user = renderScreen();
    await user.click(await screen.findByRole('button', { name: 'New campaign' }));
    const dialog = await screen.findByRole('dialog', { name: 'New campaign' });
    await user.click(within(dialog).getByRole('radio', { name: 'Direct sponsorship' }));
    await user.type(within(dialog).getByRole('textbox', { name: /^Name/ }), 'Sponsor week');
    await user.click(within(dialog).getByRole('button', { name: 'Choose Image' }));
    await user.type(
      within(dialog).getByRole('textbox', { name: /^Image description/ }),
      'A sponsor',
    );
    await user.type(
      within(dialog).getByRole('textbox', { name: /^Where it leads/ }),
      'http://x.example',
    );
    await user.click(within(dialog).getByRole('checkbox', { name: 'Homepage leaderboard' }));
    await user.click(within(dialog).getByRole('button', { name: 'Add campaign' }));
    expect(
      await within(dialog).findByText(
        'Use an https:// address or a path on this site that starts with /.',
      ),
    ).toBeDefined();

    await user.clear(within(dialog).getByRole('textbox', { name: /^Where it leads/ }));
    await user.type(within(dialog).getByRole('textbox', { name: /^Where it leads/ }), '/games/new');
    await user.click(within(dialog).getByRole('button', { name: 'Add campaign' }));
    await waitFor(() => {
      expect(api.createAdCampaign).toHaveBeenCalledTimes(1);
    });
    expect(api.createAdCampaign.mock.calls[0]?.[0]).toEqual({
      kind: 'SPONSOR',
      name: 'Sponsor week',
      imageMediaId: PICKED.id,
      targetUrl: '/games/new',
      altText: 'A sponsor',
      startsAt: '2026-12-16T12:00:00.000Z',
      endsAt: null,
      priority: 0,
      isEnabled: true,
      placementIds: [AD_IDS.leaderboard],
    });
  });
});
