import { screen, waitFor, within } from '@testing-library/react';
import type {
  AdminAdPlacement,
  AdminAdProvider,
  CreateAdPlacementBody,
  UpdateAdPlacementBody,
} from '@zappyo/validation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { toast } from '@/components/feedback/toast-store';
import { ApiError } from '@/services/api-error';
import { renderInPanel } from '@/test/admin-users-samples';
import {
  AD_IDS,
  sampleAdPlacement,
  sampleAdPlacements,
  sampleAdProviders,
} from '@/test/ads-samples';
import { memoryRouter } from '@/test/memory-router';

import { AdPlacementsScreen } from './placements-screen';

const api = vi.hoisted(() => ({
  listAdPlacements: vi.fn<() => Promise<AdminAdPlacement[]>>(),
  listAdProviders: vi.fn<() => Promise<AdminAdProvider[]>>(),
  createAdPlacement: vi.fn<(body: CreateAdPlacementBody) => Promise<AdminAdPlacement>>(),
  updateAdPlacement:
    vi.fn<(placementId: string, body: UpdateAdPlacementBody) => Promise<AdminAdPlacement>>(),
  deleteAdPlacement: vi.fn<(placementId: string) => Promise<void>>(),
}));
vi.mock('../api/ads.api', () => api);
vi.mock('next/navigation', () => import('@/test/memory-router'));

const CUSTOM = sampleAdPlacement({
  id: AD_IDS.custom,
  key: 'home_banner_2',
  name: 'Second banner',
  description: '',
  isSystem: false,
  filledBy: null,
  isEnabled: false,
  sortOrder: 7,
  runningCampaigns: 0,
});

beforeEach(() => {
  toast.clear();
  memoryRouter.reset('/ads/placements');
  api.listAdPlacements.mockReset().mockResolvedValue([...sampleAdPlacements(), CUSTOM]);
  api.listAdProviders.mockReset().mockResolvedValue(sampleAdProviders());
  api.createAdPlacement.mockReset().mockResolvedValue(CUSTOM);
  api.updateAdPlacement.mockReset().mockResolvedValue(sampleAdPlacement());
  api.deleteAdPlacement.mockReset().mockResolvedValue(undefined);
});

function renderScreen(manage = true): ReturnType<typeof renderInPanel> {
  return renderInPanel(<AdPlacementsScreen />, {
    permissions: manage ? ['ads.view', 'ads.manage'] : ['ads.view'],
  });
}

const row = (name: string) => screen.getByRole('row', { name: new RegExp(name) });

describe('the placements', () => {
  it('lists each placement with where it shows, its sizes and what fills it', async () => {
    renderScreen();
    await screen.findByRole('button', { name: 'Homepage leaderboard' });
    const leaderboard = row('Homepage leaderboard');
    expect(within(leaderboard).getByText('home_leaderboard')).toBeDefined();
    expect(within(leaderboard).getByText('Homepage')).toBeDefined();
    expect(within(leaderboard).getByText('728 × 90 · phones 320 × 100')).toBeDefined();
    expect(within(leaderboard).getByText('Internal promotions · 1 campaign running')).toBeDefined();
    expect(within(row('Below the player')).getByText('Off')).toBeDefined();
  });

  it('shows the loading and empty states', async () => {
    api.listAdPlacements.mockResolvedValueOnce([]);
    renderScreen();
    expect(screen.getAllByRole('status').some((status) => /Loading/.test(status.textContent))).toBe(
      true,
    );
    expect(await screen.findByText('No placements yet')).toBeDefined();
  });

  it('offers a retry when the placements cannot be read', async () => {
    api.listAdPlacements.mockRejectedValue(
      new ApiError({ status: 500, code: 'INTERNAL_ERROR', message: 'Down.', requestId: 'req-1' }),
    );
    renderScreen();
    expect(await screen.findByRole('button', { name: /Try again/ })).toBeDefined();
  });

  it('lets a viewer look only', async () => {
    renderScreen(false);
    await screen.findByText('Homepage leaderboard');
    expect(screen.queryByRole('button', { name: 'New placement' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Actions for/ })).toBeNull();
  });

  it('never offers to delete a system placement', async () => {
    const user = renderScreen();
    await user.click(
      await screen.findByRole('button', { name: 'Actions for Homepage leaderboard' }),
    );
    expect(screen.getByRole('menuitem', { name: 'Edit…' })).toBeDefined();
    expect(screen.queryByRole('menuitem', { name: 'Delete…' })).toBeNull();
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Actions for Second banner' }));
    expect(screen.getByRole('menuitem', { name: 'Delete…' })).toBeDefined();
  });

  it('turns a placement on from its row', async () => {
    const user = renderScreen();
    await user.click(await screen.findByRole('button', { name: 'Actions for Below the player' }));
    await user.click(screen.getByRole('menuitem', { name: 'Turn on' }));
    await waitFor(() => {
      expect(api.updateAdPlacement).toHaveBeenCalledWith(AD_IDS.belowPlayer, {
        isEnabled: true,
        updatedAt: '2026-12-10T10:00:00.000Z',
      });
    });
  });

  it('offers only the pages a placement may show on, and a provider that is off only disabled', async () => {
    const user = renderScreen();
    await user.click(await screen.findByRole('button', { name: 'Below the player' }));
    const dialog = await screen.findByRole('dialog', { name: 'Placement: Below the player' });
    const pages = within(dialog).getByRole('group', { name: /^Pages/ });
    expect(within(pages).getAllByRole('checkbox')).toHaveLength(1);
    expect(within(pages).getByRole('checkbox', { name: 'Game pages' })).toBeDefined();
    const filler = within(dialog).getByRole('combobox', { name: /^Filled by/ });
    const adsense = within(filler).getByRole('option', { name: 'AdSense display (off)' });
    expect(adsense.hasAttribute('disabled')).toBe(true);
    expect(within(dialog).getByRole('img', { name: /^Where it shows/ })).toBeDefined();
  });

  it('saves the devices and sizes it is shown with', async () => {
    const user = renderScreen();
    await user.click(await screen.findByRole('button', { name: 'Below the player' }));
    const dialog = await screen.findByRole('dialog', { name: 'Placement: Below the player' });
    await user.click(within(dialog).getByRole('checkbox', { name: 'Phones' }));
    const height = within(dialog).getByRole('spinbutton', { name: /^Height on tablets/ });
    await user.clear(height);
    await user.type(height, '250');
    await user.selectOptions(
      within(dialog).getByRole('combobox', { name: /^Filled by/ }),
      'internal_promo',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(api.updateAdPlacement).toHaveBeenCalledTimes(1);
    });
    expect(api.updateAdPlacement.mock.calls[0]?.[1]).toMatchObject({
      devices: ['DESKTOP'],
      pageTypes: ['game'],
      sizes: { desktop: { width: 728, height: 250 }, phone: { width: 320, height: 100 } },
      filledBy: 'internal_promo',
      updatedAt: '2026-12-10T10:00:00.000Z',
    });
  });

  it('refuses a placement with no device', async () => {
    const user = renderScreen();
    await user.click(await screen.findByRole('button', { name: 'Below the player' }));
    const dialog = await screen.findByRole('dialog', { name: 'Placement: Below the player' });
    await user.click(within(dialog).getByRole('checkbox', { name: 'Phones' }));
    await user.click(within(dialog).getByRole('checkbox', { name: 'Tablets and computers' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await within(dialog).findByText('Choose at least one device.')).toBeDefined();
    expect(api.updateAdPlacement).not.toHaveBeenCalled();
  });

  it('adds a homepage placement with its key', async () => {
    const user = renderScreen();
    await user.click(await screen.findByRole('button', { name: 'New placement' }));
    const dialog = await screen.findByRole('dialog', { name: 'New homepage placement' });
    await user.type(within(dialog).getByRole('textbox', { name: /^Key/ }), 'home_banner_3');
    await user.type(within(dialog).getByRole('textbox', { name: /^Name/ }), 'Third banner');
    await user.click(within(dialog).getByRole('button', { name: 'Add placement' }));
    await waitFor(() => {
      expect(api.createAdPlacement).toHaveBeenCalledTimes(1);
    });
    const body = api.createAdPlacement.mock.calls[0]?.[0];
    expect(body).toMatchObject({ key: 'home_banner_3', name: 'Third banner' });
    expect(body).not.toHaveProperty('pageTypes');
  });
});
