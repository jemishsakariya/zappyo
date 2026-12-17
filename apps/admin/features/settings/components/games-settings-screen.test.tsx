import { screen, waitFor, within } from '@testing-library/react';
import { GamesSettingsSchema, SETTINGS_DEFAULTS, type SaveSettingsBody } from '@zappyo/validation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { toast } from '@/components/feedback/toast-store';
import { createQueryClient } from '@/services/query-client';
import { ApiError } from '@/services/api-error';
import { renderInPanel } from '@/test/admin-users-samples';

import { settingsKeys } from '../api/settings.queries';
import type { GamesSettingsGroup } from '../lib/games-settings';
import { GamesSettingsScreen } from './games-settings-screen';

const api = vi.hoisted(() => ({
  getGamesSettings: vi.fn<() => Promise<GamesSettingsGroup>>(),
  saveGamesSettings: vi.fn<(body: SaveSettingsBody) => Promise<GamesSettingsGroup>>(),
  getRegistrationSettings: vi.fn(),
  saveRegistrationSettings: vi.fn(),
  getPlayerSettings: vi.fn(),
  savePlayerSettings: vi.fn(),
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

const SAVED_AT = '2026-12-12T10:00:00.000Z';
const NEVER_SAVED: GamesSettingsGroup = { values: SETTINGS_DEFAULTS.games, updatedAt: null };

function apiError(status: number, code: ApiError['code']): ApiError {
  return new ApiError({ status, code, message: 'Refused.', requestId: 'req-3' });
}

function renderScreen(client = createQueryClient()): ReturnType<typeof renderInPanel> {
  return renderInPanel(<GamesSettingsScreen />, { permissions: ['settings.manage'], client });
}

const form = () => screen.getByRole('form', { name: 'Games settings' });
const domainsBox = () => within(form()).getByRole('textbox', { name: 'Trusted external domains' });
const keptBox = () =>
  within(form()).getByRole('spinbutton', { name: /Inactive versions kept per game/ });
const ageBox = () =>
  within(form()).getByRole('spinbutton', { name: /Only delete versions older than/ });

beforeEach(() => {
  api.getGamesSettings.mockReset().mockResolvedValue(NEVER_SAVED);
  api.saveGamesSettings.mockReset().mockImplementation((body) =>
    Promise.resolve({
      values: GamesSettingsSchema.parse(body.values),
      updatedAt: SAVED_AT,
    }),
  );
  toast.clear();
});

describe('the Games settings screen', () => {
  it('shows the settings under its section, the defaults while never saved', async () => {
    renderScreen();
    await screen.findByRole('form', { name: 'Games settings' });
    expect(screen.getByRole('heading', { level: 1, name: 'Settings' })).toBeDefined();
    const nav = screen.getByRole('navigation', { name: 'Settings sections' });
    const games = within(nav).getByRole('link', { name: 'Games' });
    expect(games.getAttribute('aria-current')).toBe('page');
    expect(games.getAttribute('href')).toBe('/system/settings/games');
    expect(domainsBox()).toHaveProperty('value', '');
    expect(keptBox()).toHaveProperty('value', '5');
    expect(ageBox()).toHaveProperty('value', '7');
    expect(within(form()).getByText(/up to five minutes to work on the website/)).toBeDefined();
  });

  it('saves the whole group from the version it loaded, then from the saved one', async () => {
    const client = createQueryClient();
    const user = renderScreen(client);
    await screen.findByRole('form', { name: 'Games settings' });
    await user.type(domainsBox(), 'Gamezop.com{Enter}{Enter}play.example.org');
    await user.clear(keptBox());
    await user.type(keptBox(), '3');
    await user.click(within(form()).getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Games settings saved')).toBeDefined();
    expect(api.saveGamesSettings).toHaveBeenCalledWith({
      values: {
        trustedExternalDomains: ['gamezop.com', 'play.example.org'],
        keptInactiveBuilds: 3,
        inactiveBuildMinAgeDays: 7,
        playerDefaults: SETTINGS_DEFAULTS.games.playerDefaults,
      },
      updatedAt: null,
    });
    // The form shows what was saved: the domains lowercased, one per line. The cache holds the saved group.
    expect(domainsBox()).toHaveProperty('value', 'gamezop.com\nplay.example.org');
    // This screen does not edit the player defaults (P7-AD-07): it sends them back as loaded.
    expect(client.getQueryData(settingsKeys.group('games'))).toEqual({
      values: {
        trustedExternalDomains: ['gamezop.com', 'play.example.org'],
        keptInactiveBuilds: 3,
        inactiveBuildMinAgeDays: 7,
        playerDefaults: SETTINGS_DEFAULTS.games.playerDefaults,
      },
      updatedAt: SAVED_AT,
    });

    await user.clear(ageBox());
    await user.type(ageBox(), '0');
    await user.click(within(form()).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(api.saveGamesSettings).toHaveBeenCalledTimes(2);
    });
    expect(api.saveGamesSettings.mock.lastCall?.[0]).toEqual({
      values: {
        trustedExternalDomains: ['gamezop.com', 'play.example.org'],
        keptInactiveBuilds: 3,
        inactiveBuildMinAgeDays: 0,
        playerDefaults: SETTINGS_DEFAULTS.games.playerDefaults,
      },
      updatedAt: SAVED_AT,
    });
  });

  it('sends the stored player defaults back unchanged, so a save never resets them', async () => {
    const playerDefaults = {
      aspectRatio: '9:16',
      orientation: 'PORTRAIT',
      isFullscreenAllowed: false,
      loadingTimeoutSeconds: 120,
    } as const;
    api.getGamesSettings.mockResolvedValue({
      values: { ...SETTINGS_DEFAULTS.games, playerDefaults },
      updatedAt: SAVED_AT,
    });
    const user = renderScreen();
    await screen.findByRole('form', { name: 'Games settings' });
    await user.clear(keptBox());
    await user.type(keptBox(), '4');
    await user.click(within(form()).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(api.saveGamesSettings).toHaveBeenCalledTimes(1);
    });
    expect(api.saveGamesSettings.mock.lastCall?.[0]).toEqual({
      values: { ...SETTINGS_DEFAULTS.games, keptInactiveBuilds: 4, playerDefaults },
      updatedAt: SAVED_AT,
    });
  });

  it('names a wrong domain line and keeps the numbers within limits, sending nothing', async () => {
    const user = renderScreen();
    await screen.findByRole('form', { name: 'Games settings' });
    await user.type(domainsBox(), 'gamezop.com{Enter}https://example.org/games');
    await user.clear(keptBox());
    await user.type(keptBox(), '51');
    await user.clear(ageBox());
    await user.type(ageBox(), '400');
    await user.click(within(form()).getByRole('button', { name: 'Save' }));
    expect(
      await within(form()).findByText(
        'Line 2: use a domain name such as gamezop.com, without https:// or a path.',
      ),
    ).toBeDefined();
    expect(within(form()).getByText('Keep at most 50 versions.')).toBeDefined();
    expect(within(form()).getByText('Use at most 365 days.')).toBeDefined();
    expect(api.saveGamesSettings).not.toHaveBeenCalled();
  });

  it('opens the stale dialog, and saves from the latest version after the reload', async () => {
    api.saveGamesSettings.mockRejectedValueOnce(apiError(409, 'STALE_UPDATE'));
    // A cached group that still counts as fresh: the reload reads the API all the same.
    const client = createQueryClient();
    client.setQueryDefaults(settingsKeys.all, { staleTime: 60_000 });
    const user = renderScreen(client);
    await screen.findByRole('form', { name: 'Games settings' });
    await user.type(domainsBox(), 'gamezop.com');
    await user.click(within(form()).getByRole('button', { name: 'Save' }));
    const dialog = await screen.findByRole('alertdialog', {
      name: 'Someone else saved this while you were editing',
    });
    expect(within(dialog).getByText('Trusted external domains:')).toBeDefined();
    api.getGamesSettings.mockResolvedValue({
      values: { ...SETTINGS_DEFAULTS.games, trustedExternalDomains: ['theirs.example.com'] },
      updatedAt: '2026-12-11T10:00:00.000Z',
    });
    await user.click(within(dialog).getByRole('button', { name: 'Load the latest version' }));
    await waitFor(() => {
      expect(domainsBox()).toHaveProperty('value', 'theirs.example.com');
    });
    await user.type(domainsBox(), '{Enter}gamezop.com');
    await user.click(within(form()).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(api.saveGamesSettings).toHaveBeenCalledTimes(2);
    });
    expect(api.saveGamesSettings.mock.lastCall?.[0]).toMatchObject({
      values: { trustedExternalDomains: ['theirs.example.com', 'gamezop.com'] },
      updatedAt: '2026-12-11T10:00:00.000Z',
    });
  });

  it('says when the settings could not be loaded, and tries again', async () => {
    api.getGamesSettings.mockRejectedValueOnce(apiError(500, 'INTERNAL_ERROR'));
    const user = renderScreen();
    const retry = await screen.findByRole('button', { name: 'Try again' });
    expect(screen.getByText(/We could not load the games settings/)).toBeDefined();
    await user.click(retry);
    expect(await screen.findByRole('form', { name: 'Games settings' })).toBeDefined();
  });
});
