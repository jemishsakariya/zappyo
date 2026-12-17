import { screen, waitFor, within } from '@testing-library/react';
import {
  AdminBrandingSettingsSchema,
  AnalyticsSettingsSchema,
  GamesSettingsSchema,
  GeneralSettingsSchema,
  MaintenanceSettingsSchema,
  SETTINGS_DEFAULTS,
  UploadsSettingsSchema,
  type AdminBrandingSettings,
  type SaveAdminBrandingSettingsBody,
  type SaveSettingsBody,
} from '@zappyo/validation';
import type { JSX } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { toast } from '@/components/feedback/toast-store';
import { ApiError } from '@/services/api-error';
import { renderInPanel } from '@/test/admin-users-samples';
import { attributeOf, textOf } from '@/test/dom-text';

import type { AnalyticsSettingsGroup } from '../lib/analytics-settings';
import type { GamesSettingsGroup } from '../lib/games-settings';
import type { GeneralSettingsGroup } from '../lib/general-settings';
import type { MaintenanceSettingsGroup } from '../lib/maintenance-settings';
import type { UploadsSettingsGroup } from '../lib/uploads-settings';

import { AnalyticsSettingsScreen } from './analytics-settings-screen';
import { BrandingSettingsScreen } from './branding-settings-screen';
import { GeneralSettingsScreen } from './general-settings-screen';
import { MaintenanceSettingsScreen } from './maintenance-settings-screen';
import { PlayerDefaultsScreen } from './player-defaults-screen';
import { UploadsSettingsScreen } from './uploads-settings-screen';

const api = vi.hoisted(() => ({
  getGeneralSettings: vi.fn<() => Promise<GeneralSettingsGroup>>(),
  saveGeneralSettings: vi.fn<(body: SaveSettingsBody) => Promise<GeneralSettingsGroup>>(),
  getBrandingSettings: vi.fn<() => Promise<AdminBrandingSettings>>(),
  saveBrandingSettings:
    vi.fn<(body: SaveAdminBrandingSettingsBody) => Promise<AdminBrandingSettings>>(),
  getMaintenanceSettings: vi.fn<() => Promise<MaintenanceSettingsGroup>>(),
  saveMaintenanceSettings: vi.fn<(body: SaveSettingsBody) => Promise<MaintenanceSettingsGroup>>(),
  getUploadsSettings: vi.fn<() => Promise<UploadsSettingsGroup>>(),
  saveUploadsSettings: vi.fn<(body: SaveSettingsBody) => Promise<UploadsSettingsGroup>>(),
  getAnalyticsSettings: vi.fn<() => Promise<AnalyticsSettingsGroup>>(),
  saveAnalyticsSettings: vi.fn<(body: SaveSettingsBody) => Promise<AnalyticsSettingsGroup>>(),
  getGamesSettings: vi.fn<() => Promise<GamesSettingsGroup>>(),
  saveGamesSettings: vi.fn<(body: SaveSettingsBody) => Promise<GamesSettingsGroup>>(),
  getFeaturesSettings: vi.fn(),
  saveFeaturesSettings: vi.fn(),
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
}));
vi.mock('../api/settings.api', () => api);

const SAVED_AT = '2026-12-17T09:00:00.000Z';
const LOGO_ID = '0190b5a4-0000-7000-8000-0000000000a1';
const ICON_ID = '0190b5a4-0000-7000-8000-0000000000a2';

function imageOf(id: string, altText: string): NonNullable<AdminBrandingSettings['logo']> {
  return {
    id,
    kind: 'IMAGE',
    status: 'READY',
    url: `https://assets.example.test/media/${id}/512.webp`,
    width: 512,
    height: 512,
    altText,
  };
}

function apiError(status: number, code: ApiError['code']): ApiError {
  return new ApiError({ status, code, message: 'Refused.', requestId: 'req-settings-7' });
}

/** Answers a save with the saved values checked by the group's schema, as the API does. */
function savedWith<Values>(schema: { parse: (values: unknown) => Values }) {
  return (body: SaveSettingsBody): Promise<{ values: Values; updatedAt: string }> =>
    Promise.resolve({ values: schema.parse(body.values), updatedAt: SAVED_AT });
}

function renderScreen(
  element: JSX.Element,
  permissions: NonNullable<Parameters<typeof renderInPanel>[1]>['permissions'] = [
    'settings.manage',
  ],
): ReturnType<typeof renderInPanel> {
  return renderInPanel(element, { permissions });
}

const formNamed = (name: string): Promise<HTMLElement> => screen.findByRole('form', { name });
const saveIn = (form: HTMLElement): HTMLElement =>
  within(form).getByRole('button', { name: 'Save' });

beforeEach(() => {
  toast.clear();
  api.getGeneralSettings
    .mockReset()
    .mockResolvedValue({ values: SETTINGS_DEFAULTS.general, updatedAt: null });
  api.saveGeneralSettings.mockReset().mockImplementation(savedWith(GeneralSettingsSchema));
  api.getBrandingSettings.mockReset().mockResolvedValue(
    AdminBrandingSettingsSchema.parse({
      values: { logoMediaId: LOGO_ID, iconMediaId: ICON_ID, faviconMediaId: null },
      logo: imageOf(LOGO_ID, 'Zappyo logo'),
      icon: imageOf(ICON_ID, 'Zappyo icon'),
      favicon: null,
      updatedAt: SAVED_AT,
    }),
  );
  api.saveBrandingSettings.mockReset().mockImplementation((body) =>
    Promise.resolve({
      values: body.values,
      logo: body.values.logoMediaId === null ? null : imageOf(LOGO_ID, 'Zappyo logo'),
      icon: body.values.iconMediaId === null ? null : imageOf(ICON_ID, 'Zappyo icon'),
      favicon: null,
      updatedAt: SAVED_AT,
    }),
  );
  api.getMaintenanceSettings
    .mockReset()
    .mockResolvedValue({ values: SETTINGS_DEFAULTS.maintenance, updatedAt: null });
  api.saveMaintenanceSettings.mockReset().mockImplementation(savedWith(MaintenanceSettingsSchema));
  api.getUploadsSettings
    .mockReset()
    .mockResolvedValue({ values: SETTINGS_DEFAULTS.uploads, updatedAt: null });
  api.saveUploadsSettings.mockReset().mockImplementation(savedWith(UploadsSettingsSchema));
  api.getAnalyticsSettings
    .mockReset()
    .mockResolvedValue({ values: SETTINGS_DEFAULTS.analytics, updatedAt: null });
  api.saveAnalyticsSettings.mockReset().mockImplementation(savedWith(AnalyticsSettingsSchema));
  api.getGamesSettings.mockReset().mockResolvedValue({
    values: { ...SETTINGS_DEFAULTS.games, trustedExternalDomains: ['gamezop.com'] },
    updatedAt: SAVED_AT,
  });
  api.saveGamesSettings.mockReset().mockImplementation(savedWith(GamesSettingsSchema));
});

describe('every Phase 7 settings screen', () => {
  const SCREENS = [
    ['General', () => <GeneralSettingsScreen />, 'getGeneralSettings', 'the general settings'],
    ['Branding', () => <BrandingSettingsScreen />, 'getBrandingSettings', 'the branding settings'],
    [
      'Maintenance',
      () => <MaintenanceSettingsScreen />,
      'getMaintenanceSettings',
      'the maintenance settings',
    ],
    ['Game uploads', () => <UploadsSettingsScreen />, 'getUploadsSettings', 'the upload settings'],
    ['Player defaults', () => <PlayerDefaultsScreen />, 'getGamesSettings', 'the player defaults'],
    [
      'Analytics',
      () => <AnalyticsSettingsScreen />,
      'getAnalyticsSettings',
      'the analytics settings',
    ],
  ] as const;

  it.each(SCREENS)(
    '%s shows a loading state, then its section marked in the settings navigation',
    async (section, element, _read, subject) => {
      renderScreen(element());
      expect(screen.getByText(`Loading ${subject}`)).toBeDefined();
      await screen.findByRole('button', { name: 'Save' });
      const nav = screen.getByRole('navigation', { name: 'Settings sections' });
      const link = within(nav).getByRole('link', { name: section });
      expect(attributeOf(link, 'aria-current')).toBe('page');
    },
  );

  it.each(SCREENS)(
    '%s shows the error state with the request id',
    async (_section, element, read, subject) => {
      api[read].mockRejectedValue(apiError(500, 'INTERNAL_ERROR'));
      renderScreen(element());
      expect(await screen.findByText(`We could not load ${subject}`)).toBeDefined();
      expect(screen.getByText(/req-settings-7/)).toBeDefined();
    },
  );
});

describe('the General settings', () => {
  it('refuses an empty or long site name and saves the whole group', async () => {
    const user = renderScreen(<GeneralSettingsScreen />);
    const form = await formNamed('General settings');
    const name = within(form).getByRole('textbox', { name: /Site name/ });
    await user.clear(name);
    await user.click(saveIn(form));
    expect(await within(form).findByText('Enter the site name.')).toBeDefined();
    await user.type(name, 'x'.repeat(61));
    await user.click(saveIn(form));
    expect(await within(form).findByText('Use at most 60 characters.')).toBeDefined();
    expect(api.saveGeneralSettings).not.toHaveBeenCalled();

    await user.clear(name);
    await user.type(name, '  Zappyo Games ');
    await user.click(within(form).getByRole('radio', { name: 'Light' }));
    await user.click(saveIn(form));
    await waitFor(() => {
      expect(api.saveGeneralSettings).toHaveBeenCalledWith({
        values: { ...SETTINGS_DEFAULTS.general, siteName: 'Zappyo Games', defaultTheme: 'light' },
        updatedAt: null,
      });
    });
  });

  it('links the settings other screens own, only those the admin may open', async () => {
    renderScreen(<GeneralSettingsScreen />, ['settings.manage', 'seo.manage', 'navigation.manage']);
    const elsewhere = await screen.findByRole('region', { name: 'Set on other screens' });
    const links = within(elsewhere)
      .getAllByRole('link')
      .map((link) => [textOf(link), attributeOf(link, 'href')]);
    expect(links).toEqual([
      ['SEO settings', '/seo/settings'],
      ['Navigation', '/navigation'],
      ['Feature flags', '/system/feature-flags'],
    ]);
  });
});

describe('the Branding settings', () => {
  it('shows the chosen images and saves media ids, never storage keys', async () => {
    const user = renderScreen(<BrandingSettingsScreen />);
    const form = await formNamed('Branding settings');
    expect(within(form).getByRole('img', { name: 'Zappyo logo' })).toBeDefined();
    await user.click(within(form).getByRole('button', { name: 'Remove Icon' }));
    await user.click(saveIn(form));
    await waitFor(() => {
      expect(api.saveBrandingSettings).toHaveBeenCalledWith({
        values: { logoMediaId: LOGO_ID, iconMediaId: null, faviconMediaId: null },
        updatedAt: SAVED_AT,
      });
    });
    expect(JSON.stringify(api.saveBrandingSettings.mock.lastCall)).not.toContain('Key');
  });

  it('puts a refused image’s message on its field', async () => {
    api.saveBrandingSettings.mockRejectedValue(
      new ApiError({
        status: 400,
        code: 'VALIDATION_ERROR',
        message: 'Check the fields.',
        requestId: 'req-b',
        details: [{ path: 'values.iconMediaId', message: 'Choose a processed image.' }],
      }),
    );
    const user = renderScreen(<BrandingSettingsScreen />);
    const form = await formNamed('Branding settings');
    await user.click(within(form).getByRole('button', { name: 'Remove Icon' }));
    await user.click(saveIn(form));
    expect(await within(form).findByText('Choose a processed image.')).toBeDefined();
  });
});

describe('the Maintenance settings', () => {
  it('asks for the typed word before turning maintenance on, and saves nothing when cancelled', async () => {
    const user = renderScreen(<MaintenanceSettingsScreen />);
    const form = await formNamed('Maintenance mode');
    expect(textOf(screen.getByRole('region', { name: 'Where the website stands' }))).toContain(
      'open to visitors',
    );
    await user.click(within(form).getByRole('switch', { name: /Maintenance mode on/ }));
    await user.click(saveIn(form));
    let dialog = await screen.findByRole('alertdialog', { name: 'Turn maintenance mode on?' });
    const confirm = within(dialog).getByRole('button', { name: 'Turn maintenance mode on' });
    expect(attributeOf(confirm, 'disabled')).not.toBeNull();
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });
    expect(api.saveMaintenanceSettings).not.toHaveBeenCalled();

    const minutes = within(form).getByRole('spinbutton', { name: /come back after/ });
    await user.clear(minutes);
    await user.type(minutes, '30');
    await user.click(saveIn(form));
    dialog = await screen.findByRole('alertdialog', { name: 'Turn maintenance mode on?' });
    await user.type(within(dialog).getByRole('textbox'), 'MAINTENANCE');
    await user.click(within(dialog).getByRole('button', { name: 'Turn maintenance mode on' }));
    await waitFor(() => {
      expect(api.saveMaintenanceSettings).toHaveBeenCalledWith({
        values: { ...SETTINGS_DEFAULTS.maintenance, isEnabled: true, retryAfterSeconds: 1_800 },
        updatedAt: null,
      });
    });
    await waitFor(() => {
      expect(textOf(screen.getByRole('region', { name: 'Where the website stands' }))).toContain(
        'The website is in maintenance mode',
      );
    });
  });

  it('turns maintenance off without asking', async () => {
    api.getMaintenanceSettings.mockResolvedValue({
      values: { ...SETTINGS_DEFAULTS.maintenance, isEnabled: true },
      updatedAt: SAVED_AT,
    });
    const user = renderScreen(<MaintenanceSettingsScreen />);
    const form = await formNamed('Maintenance mode');
    await user.click(within(form).getByRole('switch', { name: /Maintenance mode on/ }));
    await user.click(saveIn(form));
    await waitFor(() => {
      expect(api.saveMaintenanceSettings).toHaveBeenCalledWith({
        values: { ...SETTINGS_DEFAULTS.maintenance, isEnabled: false },
        updatedAt: SAVED_AT,
      });
    });
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });
});

describe('the Game uploads settings', () => {
  it('shows sizes in MB and saves bytes, the file types cleaned', async () => {
    const user = renderScreen(<UploadsSettingsScreen />);
    const form = await formNamed('Game upload settings');
    const archive = within(form).getByRole('spinbutton', { name: /Largest game ZIP/ });
    expect(archive).toHaveProperty('value', '1024');
    await user.clear(archive);
    await user.type(archive, '512');
    const types = within(form).getByRole('textbox', { name: /File types a build may never/ });
    await user.clear(types);
    await user.type(types, '.PHP{Enter}exe{Enter}{Enter}');
    await user.click(saveIn(form));
    await waitFor(() => {
      expect(api.saveUploadsSettings).toHaveBeenCalledWith({
        values: {
          ...SETTINGS_DEFAULTS.uploads,
          maxArchiveBytes: 512 * 1024 * 1024,
          forbiddenFileExtensions: ['.php', '.exe'],
        },
        updatedAt: null,
      });
    });
  });

  it('refuses a single-file limit above the extracted size and a bad file type', async () => {
    const user = renderScreen(<UploadsSettingsScreen />);
    const form = await formNamed('Game upload settings');
    const single = within(form).getByRole('spinbutton', { name: /Largest single file/ });
    await user.clear(single);
    await user.type(single, '4096');
    const types = within(form).getByRole('textbox', { name: /File types a build may never/ });
    await user.type(types, '{Enter}.ph p');
    await user.click(saveIn(form));
    expect(
      await within(form).findByText(
        'The largest single file cannot be bigger than the largest build once extracted.',
      ),
    ).toBeDefined();
    expect(
      within(form).getByText(/use a file type such as .php \(letters and digits only\)/),
    ).toBeDefined();
    expect(api.saveUploadsSettings).not.toHaveBeenCalled();
  });
});

describe('the Analytics settings', () => {
  it('refuses a half-life longer than the window and a wrong measurement id', async () => {
    const user = renderScreen(<AnalyticsSettingsScreen />);
    const form = await formNamed('Analytics settings');
    const halfLife = within(form).getByRole('spinbutton', { name: /Trending half-life/ });
    await user.clear(halfLife);
    await user.type(halfLife, '9');
    await user.type(
      within(form).getByRole('textbox', { name: /Google Analytics measurement id/ }),
      'UA-123',
    );
    await user.click(saveIn(form));
    expect(
      await within(form).findByText('The half-life cannot be longer than the trending window.'),
    ).toBeDefined();
    expect(
      within(form).getByText('Use a measurement id such as G-AB12CD34EF, or leave it empty.'),
    ).toBeDefined();
    expect(api.saveAnalyticsSettings).not.toHaveBeenCalled();
  });

  it('saves the whole group, the measurement id upper-cased', async () => {
    const user = renderScreen(<AnalyticsSettingsScreen />);
    const form = await formNamed('Analytics settings');
    await user.click(within(form).getByRole('switch', { name: /Count visits and game loads/ }));
    await user.type(
      within(form).getByRole('textbox', { name: /Google Analytics measurement id/ }),
      'g-ab12cd34ef',
    );
    await user.click(saveIn(form));
    await waitFor(() => {
      expect(api.saveAnalyticsSettings).toHaveBeenCalledWith({
        values: {
          ...SETTINGS_DEFAULTS.analytics,
          isCollecting: false,
          googleAnalyticsMeasurementId: 'G-AB12CD34EF',
        },
        updatedAt: null,
      });
    });
  });
});

describe('the Player defaults', () => {
  it('saves the player defaults with the rest of the games group as loaded', async () => {
    const user = renderScreen(<PlayerDefaultsScreen />);
    const form = await formNamed('Player defaults');
    await user.selectOptions(
      within(form).getByRole('combobox', { name: /Orientation/ }),
      'PORTRAIT',
    );
    const timeout = within(form).getByRole('spinbutton', { name: /Loading time limit/ });
    await user.clear(timeout);
    await user.type(timeout, '90');
    await user.click(saveIn(form));
    await waitFor(() => {
      expect(api.saveGamesSettings).toHaveBeenCalledWith({
        values: {
          ...SETTINGS_DEFAULTS.games,
          trustedExternalDomains: ['gamezop.com'],
          playerDefaults: {
            ...SETTINGS_DEFAULTS.games.playerDefaults,
            orientation: 'PORTRAIT',
            loadingTimeoutSeconds: 90,
          },
        },
        updatedAt: SAVED_AT,
      });
    });
  });

  it('refuses a loading time limit out of range and a wrong aspect ratio', async () => {
    const user = renderScreen(<PlayerDefaultsScreen />);
    const form = await formNamed('Player defaults');
    const timeout = within(form).getByRole('spinbutton', { name: /Loading time limit/ });
    await user.clear(timeout);
    await user.type(timeout, '4');
    const ratio = within(form).getByRole('textbox', { name: /Aspect ratio/ });
    await user.clear(ratio);
    await user.type(ratio, 'wide');
    await user.click(saveIn(form));
    expect(await within(form).findByText('Use a number from 5 to 600.')).toBeDefined();
    expect(within(form).getByText('Use width:height, for example 16:9.')).toBeDefined();
    expect(api.saveGamesSettings).not.toHaveBeenCalled();
  });
});
