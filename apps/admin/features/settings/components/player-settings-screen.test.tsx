import { screen, waitFor, within } from '@testing-library/react';
import {
  PlayerSettingsSchema,
  RegistrationSettingsSchema,
  SETTINGS_DEFAULTS,
  type SaveSettingsBody,
} from '@zappyo/validation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { toast } from '@/components/feedback/toast-store';
import { ApiError } from '@/services/api-error';
import { renderInPanel } from '@/test/admin-users-samples';

import type { PlayerSettingsGroup, RegistrationSettingsGroup } from '../lib/player-settings';
import { PlayerSettingsScreen } from './player-settings-screen';

const api = vi.hoisted(() => ({
  getGamesSettings: vi.fn(),
  saveGamesSettings: vi.fn(),
  getRegistrationSettings: vi.fn<() => Promise<RegistrationSettingsGroup>>(),
  saveRegistrationSettings: vi.fn<(body: SaveSettingsBody) => Promise<RegistrationSettingsGroup>>(),
  getPlayerSettings: vi.fn<() => Promise<PlayerSettingsGroup>>(),
  savePlayerSettings: vi.fn<(body: SaveSettingsBody) => Promise<PlayerSettingsGroup>>(),
  getSubmissionsSettings: vi.fn(),
  saveSubmissionsSettings: vi.fn(),
  getEmailSettings: vi.fn(),
  saveEmailSettings: vi.fn(),
  sendTestEmail: vi.fn(),
  getContactSettings: vi.fn(),
  saveContactSettings: vi.fn(),
  getDeveloperTermsPage: vi.fn(),
  // The Phase 7 groups (P7-AD-07, P7-AD-08), unused here.
  getGeneralSettings: vi.fn(),
  saveGeneralSettings: vi.fn(),
  getBrandingSettings: vi.fn(),
  saveBrandingSettings: vi.fn(),
  getMaintenanceSettings: vi.fn(),
  saveMaintenanceSettings: vi.fn(),
  getUploadsSettings: vi.fn(),
  saveUploadsSettings: vi.fn(),
  getAnalyticsSettings: vi.fn(),
  saveAnalyticsSettings: vi.fn(),
  getFeaturesSettings: vi.fn(),
  saveFeaturesSettings: vi.fn(),
}));
vi.mock('../api/settings.api', () => api);

const LOADED_AT = '2026-12-10T10:00:00.000Z';
const SAVED_AT = '2026-12-15T10:00:00.000Z';

function apiError(status: number, code: ApiError['code'], details?: unknown): ApiError {
  return new ApiError({ status, code, message: 'Refused.', requestId: 'req-3', details });
}

function renderScreen(): ReturnType<typeof renderInPanel> {
  return renderInPanel(<PlayerSettingsScreen />, { permissions: ['settings.manage'] });
}

const registrationForm = () => screen.getByRole('form', { name: 'Registration settings' });
const playerForm = () => screen.getByRole('form', { name: 'Player settings' });
const votesBox = () =>
  within(playerForm()).getByRole('spinbutton', {
    name: /Show a game’s rating from this many votes/,
  });
const bytesBox = () =>
  within(playerForm()).getByRole('spinbutton', { name: /Largest saved game progress, in bytes/ });

beforeEach(() => {
  toast.clear();
  api.getRegistrationSettings
    .mockReset()
    .mockResolvedValue({ values: SETTINGS_DEFAULTS.registration, updatedAt: LOADED_AT });
  api.getPlayerSettings
    .mockReset()
    .mockResolvedValue({ values: SETTINGS_DEFAULTS.player, updatedAt: null });
  api.saveRegistrationSettings.mockReset().mockImplementation((body) =>
    Promise.resolve({
      values: RegistrationSettingsSchema.parse(body.values),
      updatedAt: SAVED_AT,
    }),
  );
  api.savePlayerSettings
    .mockReset()
    .mockImplementation((body) =>
      Promise.resolve({ values: PlayerSettingsSchema.parse(body.values), updatedAt: SAVED_AT }),
    );
});

describe('the player settings screen', () => {
  it('loads both groups under the Players section', async () => {
    renderScreen();
    await screen.findByRole('form', { name: 'Registration settings' });
    await screen.findByRole('form', { name: 'Player settings' });
    const nav = screen.getByRole('navigation', { name: 'Settings sections' });
    const players = within(nav).getByRole('link', { name: 'Players' });
    expect(players.getAttribute('aria-current')).toBe('page');
    expect(players.getAttribute('href')).toBe('/system/settings/players');
    const open = within(registrationForm()).getByRole('switch', {
      name: 'Visitors can create accounts',
    });
    expect(open.getAttribute('aria-checked')).toBe('false');
    expect(votesBox()).toHaveProperty('value', '10');
    expect(bytesBox()).toHaveProperty('value', '16384');
  });

  it('saves each group whole, with the updatedAt it loaded', async () => {
    const user = renderScreen();
    await screen.findByRole('form', { name: 'Registration settings' });
    await user.click(
      within(registrationForm()).getByRole('switch', { name: 'Visitors can create accounts' }),
    );
    await user.click(within(registrationForm()).getByRole('button', { name: 'Save' }));
    expect(
      await screen.findByText(
        'Registration settings saved. The website updates within a few seconds.',
      ),
    ).toBeDefined();
    expect(api.saveRegistrationSettings).toHaveBeenCalledWith({
      values: { isOpen: true },
      updatedAt: LOADED_AT,
    });

    await screen.findByRole('form', { name: 'Player settings' });
    await user.clear(votesBox());
    await user.type(votesBox(), '0');
    await user.click(within(playerForm()).getByRole('button', { name: 'Save' }));
    expect(
      await screen.findByText('Player settings saved. The website updates within a few seconds.'),
    ).toBeDefined();
    expect(api.savePlayerSettings).toHaveBeenCalledWith({
      values: { ratingMinimumVotes: 0, progressMaxBytes: 16_384 },
      updatedAt: null,
    });
  });

  it('keeps the numbers within their limits, sending nothing', async () => {
    const user = renderScreen();
    await screen.findByRole('form', { name: 'Player settings' });
    await user.clear(votesBox());
    await user.type(votesBox(), '10001');
    await user.clear(bytesBox());
    await user.type(bytesBox(), '512');
    await user.click(within(playerForm()).getByRole('button', { name: 'Save' }));
    expect(await within(playerForm()).findByText('Use at most 10,000 votes.')).toBeDefined();
    expect(within(playerForm()).getByText('Use at least 1,024 bytes.')).toBeDefined();
    expect(api.savePlayerSettings).not.toHaveBeenCalled();
  });

  it('puts the API’s field errors on their fields', async () => {
    api.savePlayerSettings.mockRejectedValueOnce(
      apiError(400, 'VALIDATION_ERROR', [
        { path: 'values.progressMaxBytes', message: 'Too large for the Game SDK.' },
      ]),
    );
    const user = renderScreen();
    await screen.findByRole('form', { name: 'Player settings' });
    await user.clear(bytesBox());
    await user.type(bytesBox(), '8192');
    await user.click(within(playerForm()).getByRole('button', { name: 'Save' }));
    expect(await within(playerForm()).findByText('Too large for the Game SDK.')).toBeDefined();
    expect(bytesBox().getAttribute('aria-invalid')).toBe('true');
  });

  it('says when someone else saved the group meanwhile', async () => {
    api.saveRegistrationSettings.mockRejectedValueOnce(apiError(409, 'STALE_UPDATE'));
    const user = renderScreen();
    await screen.findByRole('form', { name: 'Registration settings' });
    await user.click(
      within(registrationForm()).getByRole('switch', { name: 'Visitors can create accounts' }),
    );
    await user.click(within(registrationForm()).getByRole('button', { name: 'Save' }));
    expect(
      await screen.findByRole('alertdialog', {
        name: 'Someone else saved this while you were editing',
      }),
    ).toBeDefined();
  });

  it('says when a group could not be loaded, and still shows the other', async () => {
    api.getPlayerSettings.mockRejectedValue(apiError(500, 'INTERNAL_ERROR'));
    renderScreen();
    expect(await screen.findByText('We could not load the player settings')).toBeDefined();
    await waitFor(() => {
      expect(screen.getByRole('form', { name: 'Registration settings' })).toBeDefined();
    });
  });
});
