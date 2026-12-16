import { screen, waitFor, within } from '@testing-library/react';
import type {
  AdminAdPlacement,
  AdminAdUnit,
  CreateAdUnitBody,
  UpdateAdUnitBody,
} from '@zappyo/validation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { toast } from '@/components/feedback/toast-store';
import { ApiError } from '@/services/api-error';
import { renderInPanel } from '@/test/admin-users-samples';
import { AD_IDS, sampleAdPlacements, sampleAdUnit } from '@/test/ads-samples';
import { memoryRouter } from '@/test/memory-router';

import { AdUnitsScreen } from './units-screen';

const api = vi.hoisted(() => ({
  listAdUnits: vi.fn<() => Promise<AdminAdUnit[]>>(),
  listAdPlacements: vi.fn<() => Promise<AdminAdPlacement[]>>(),
  createAdUnit: vi.fn<(body: CreateAdUnitBody) => Promise<AdminAdUnit>>(),
  updateAdUnit: vi.fn<(unitId: string, body: UpdateAdUnitBody) => Promise<AdminAdUnit>>(),
  deleteAdUnit: vi.fn<(unitId: string) => Promise<void>>(),
}));
vi.mock('../api/ads.api', () => api);
vi.mock('next/navigation', () => import('@/test/memory-router'));

beforeEach(() => {
  toast.clear();
  memoryRouter.reset('/ads/units');
  api.listAdUnits.mockReset().mockResolvedValue([
    sampleAdUnit(),
    sampleAdUnit({
      id: '01900000-0000-7000-8000-00000000c002',
      provider: 'h5_games_ads',
      format: 'INTERSTITIAL',
      name: 'Breaks',
      providerUnitId: '',
      placement: null,
    }),
  ]);
  // The display unit fills Below the player; the leaderboard is our own promotions'.
  api.listAdPlacements.mockReset().mockResolvedValue(
    sampleAdPlacements().map((placement) =>
      placement.id === AD_IDS.belowPlayer
        ? {
            ...placement,
            unit: {
              id: AD_IDS.unit,
              name: 'Leaderboard unit',
              providerUnitId: '1234567890',
              isEnabled: true,
            },
          }
        : placement,
    ),
  );
  api.createAdUnit.mockReset().mockResolvedValue(sampleAdUnit());
  api.updateAdUnit.mockReset().mockResolvedValue(sampleAdUnit());
  api.deleteAdUnit.mockReset().mockResolvedValue(undefined);
});

function renderScreen(): ReturnType<typeof renderInPanel> {
  return renderInPanel(<AdUnitsScreen />, { permissions: ['ads.view', 'ads.manage'] });
}

async function openNew(user: ReturnType<typeof renderInPanel>): Promise<HTMLElement> {
  await user.click(await screen.findByRole('button', { name: 'New ad unit' }));
  return screen.findByRole('dialog', { name: 'New ad unit' });
}

describe('the ad units', () => {
  it('lists each unit with its provider, kind, id and placement', async () => {
    renderScreen();
    await screen.findByRole('button', { name: 'Leaderboard unit' });
    const display = screen.getByRole('row', { name: /Leaderboard unit/ });
    expect(within(display).getByText('1234567890')).toBeDefined();
    expect(within(display).getByText('Below the player')).toBeDefined();
    const inGame = screen.getByRole('row', { name: /Breaks/ });
    expect(within(inGame).getByText('Interstitial')).toBeDefined();
    expect(within(inGame).getByText('In games')).toBeDefined();
  });

  it('checks the unit id with the provider’s pattern', async () => {
    const user = renderScreen();
    const dialog = await openNew(user);
    await user.type(within(dialog).getByRole('textbox', { name: /^Name/ }), 'Sidebar');
    await user.type(within(dialog).getByRole('textbox', { name: /^Ad unit id/ }), '12345');
    await user.click(within(dialog).getByRole('button', { name: 'Add ad unit' }));
    expect(
      await within(dialog).findByText('Use the ad unit id as AdSense shows it: 10 digits.'),
    ).toBeDefined();
    expect(api.createAdUnit).not.toHaveBeenCalled();

    // H5 Games Ads works without a unit id.
    await user.selectOptions(
      within(dialog).getByRole('combobox', { name: /^Provider/ }),
      'h5_games_ads',
    );
    await user.clear(within(dialog).getByRole('textbox', { name: /^Ad unit id/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Add ad unit' }));
    await waitFor(() => {
      expect(api.createAdUnit).toHaveBeenCalledWith({
        provider: 'h5_games_ads',
        format: 'INTERSTITIAL',
        name: 'Sidebar',
        providerUnitId: '',
        placementId: null,
        isEnabled: true,
      });
    });
  });

  it('offers only the kinds a provider serves, and placements only to display units', async () => {
    const user = renderScreen();
    const dialog = await openNew(user);
    const kind = () => within(dialog).getByRole('combobox', { name: /^Kind of ad/ });
    expect(
      within(kind())
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Display (a box on the page)']);
    // Below the player has its unit and the leaderboard is our own promotions': none is offered.
    const placement = within(dialog).getByRole('combobox', { name: /^Placement it fills/ });
    expect(
      within(placement)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['None yet']);

    await user.selectOptions(
      within(dialog).getByRole('combobox', { name: /^Provider/ }),
      'h5_games_ads',
    );
    expect(
      within(kind())
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Interstitial (between levels)', 'Rewarded (the player chooses to watch)']);
    expect(within(dialog).queryByRole('combobox', { name: /^Placement it fills/ })).toBeNull();
  });

  it('links a display unit to the empty placement', async () => {
    api.listAdUnits.mockResolvedValue([]);
    api.listAdPlacements.mockResolvedValue(sampleAdPlacements());
    const user = renderScreen();
    const dialog = await openNew(user);
    await user.type(within(dialog).getByRole('textbox', { name: /^Name/ }), 'Under the game');
    await user.type(within(dialog).getByRole('textbox', { name: /^Ad unit id/ }), '9876543210');
    await user.selectOptions(
      within(dialog).getByRole('combobox', { name: /^Placement it fills/ }),
      AD_IDS.belowPlayer,
    );
    await user.click(within(dialog).getByRole('button', { name: 'Add ad unit' }));
    await waitFor(() => {
      expect(api.createAdUnit).toHaveBeenCalledWith(
        expect.objectContaining({ providerUnitId: '9876543210', placementId: AD_IDS.belowPlayer }),
      );
    });
  });

  it('puts a placement another unit took meanwhile on the placement field', async () => {
    api.listAdUnits.mockResolvedValue([]);
    api.listAdPlacements.mockResolvedValue(sampleAdPlacements());
    api.createAdUnit.mockRejectedValueOnce(
      new ApiError({
        status: 409,
        code: 'PLACEMENT_HAS_UNIT',
        message: 'This placement already has an ad unit.',
        requestId: 'req-1',
      }),
    );
    const user = renderScreen();
    const dialog = await openNew(user);
    await user.type(within(dialog).getByRole('textbox', { name: /^Name/ }), 'Under the game');
    await user.type(within(dialog).getByRole('textbox', { name: /^Ad unit id/ }), '9876543210');
    await user.selectOptions(
      within(dialog).getByRole('combobox', { name: /^Placement it fills/ }),
      AD_IDS.belowPlayer,
    );
    await user.click(within(dialog).getByRole('button', { name: 'Add ad unit' }));
    const placement = within(dialog).getByRole('combobox', { name: /^Placement it fills/ });
    await waitFor(() => {
      expect(placement.getAttribute('aria-invalid')).toBe('true');
    });
    expect(
      within(dialog).getAllByText('This placement already has an ad unit.').length,
    ).toBeGreaterThan(0);
  });
});
