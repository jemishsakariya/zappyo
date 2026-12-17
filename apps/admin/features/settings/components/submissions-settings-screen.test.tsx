import { cleanup, screen, waitFor, within } from '@testing-library/react';
import {
  SETTINGS_DEFAULTS,
  SubmissionsSettingsSchema,
  type PermissionKey,
  type SaveSettingsBody,
} from '@zappyo/validation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { toast } from '@/components/feedback/toast-store';
import { renderInPanel } from '@/test/admin-users-samples';
import { attributeOf, textOf } from '@/test/dom-text';

import type { DeveloperTermsPage } from '../api/settings.api';
import type { SubmissionsSettingsGroup } from '../lib/submission-settings';
import { SubmissionsSettingsScreen } from './submissions-settings-screen';

const api = vi.hoisted(() => ({
  getGamesSettings: vi.fn(),
  saveGamesSettings: vi.fn(),
  getRegistrationSettings: vi.fn(),
  saveRegistrationSettings: vi.fn(),
  getPlayerSettings: vi.fn(),
  savePlayerSettings: vi.fn(),
  getSubmissionsSettings: vi.fn<() => Promise<SubmissionsSettingsGroup>>(),
  saveSubmissionsSettings: vi.fn<(body: SaveSettingsBody) => Promise<SubmissionsSettingsGroup>>(),
  getEmailSettings: vi.fn(),
  saveEmailSettings: vi.fn(),
  sendTestEmail: vi.fn(),
  getContactSettings: vi.fn(),
  saveContactSettings: vi.fn(),
  getDeveloperTermsPage: vi.fn<() => Promise<DeveloperTermsPage | null>>(),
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
const SAVED_AT = '2026-12-16T10:00:00.000Z';
const TERMS_ID = '01900000-0000-7000-8000-00000000d7e1';

function renderScreen(
  permissions: readonly PermissionKey[] = ['settings.manage', 'pages.manage'],
): ReturnType<typeof renderInPanel> {
  return renderInPanel(<SubmissionsSettingsScreen />, { permissions });
}

const form = () => screen.getByRole('form', { name: 'Submissions settings' });
const status = () => screen.getByRole('region', { name: 'Where submissions stand' });
const zipBox = () => within(form()).getByRole('spinbutton', { name: /Largest game ZIP, in MB/ });

beforeEach(() => {
  toast.clear();
  api.getSubmissionsSettings
    .mockReset()
    .mockResolvedValue({ values: SETTINGS_DEFAULTS.submissions, updatedAt: LOADED_AT });
  api.saveSubmissionsSettings.mockReset().mockImplementation((body) =>
    Promise.resolve({
      values: SubmissionsSettingsSchema.parse(body.values),
      updatedAt: SAVED_AT,
    }),
  );
  api.getDeveloperTermsPage.mockReset().mockResolvedValue({ id: TERMS_ID, status: 'PUBLISHED' });
});

describe('the submissions settings screen', () => {
  it('shows a loading state, then the group under the Submissions section', async () => {
    renderScreen();
    expect(screen.getByText('Loading the submissions settings')).toBeDefined();
    await screen.findByRole('form', { name: 'Submissions settings' });
    const nav = screen.getByRole('navigation', { name: 'Settings sections' });
    const link = within(nav).getByRole('link', { name: 'Submissions' });
    expect(attributeOf(link, 'aria-current')).toBe('page');
    expect(
      within(nav)
        .getAllByRole('link')
        .map((each) => textOf(each)),
    ).toEqual([
      'General',
      'Branding',
      'Maintenance',
      'Games',
      'Player defaults',
      'Game uploads',
      'Players',
      'Submissions',
      'Email',
      'Contact form',
      'Analytics',
    ]);
    const open = within(form()).getByRole('switch', { name: 'Developers can send games' });
    expect(attributeOf(open, 'aria-checked')).toBe('true');
    expect(zipBox()).toHaveProperty('value', '500');
    const custom = within(form()).getByRole('checkbox', { name: 'Custom' });
    expect(custom).toHaveProperty('checked', false);
    expect(within(form()).getByRole('checkbox', { name: 'HTML5' })).toHaveProperty('checked', true);
  });

  it('says submissions are open only with the switch on and the terms page published', async () => {
    renderScreen();
    await waitFor(() => {
      expect(textOf(status())).toContain('Developers can send games now');
    });
    expect(textOf(status())).toContain('Published');
    expect(
      attributeOf(
        within(status()).getByRole('link', { name: 'Open the developer terms page' }),
        'href',
      ),
    ).toBe(`/pages/${TERMS_ID}`);
  });

  it('explains that an unpublished or missing terms page keeps the form closed', async () => {
    api.getDeveloperTermsPage.mockResolvedValueOnce({ id: TERMS_ID, status: 'DRAFT' });
    renderScreen();
    await waitFor(() => {
      expect(textOf(status())).toContain('the developer terms page is not published');
    });
    cleanup();

    api.getDeveloperTermsPage.mockResolvedValueOnce(null);
    renderScreen();
    await waitFor(() => {
      expect(textOf(status())).toContain('There is no developer terms page yet.');
    });
    expect(
      attributeOf(
        within(status()).getByRole('link', { name: 'Create it with the slug developer-terms' }),
        'href',
      ),
    ).toBe('/pages/new');
  });

  it('says the switch is off, and asks nothing about pages without pages.manage', async () => {
    api.getSubmissionsSettings.mockResolvedValue({
      values: { ...SETTINGS_DEFAULTS.submissions, isOpen: false },
      updatedAt: LOADED_AT,
    });
    renderScreen(['settings.manage']);
    await screen.findByRole('form', { name: 'Submissions settings' });
    expect(textOf(status())).toContain('Submissions are closed: the switch is off.');
    expect(api.getDeveloperTermsPage).not.toHaveBeenCalled();
    expect(within(status()).queryByRole('link')).toBeNull();
  });

  it('saves the whole group with the updatedAt it loaded, and the status follows', async () => {
    const user = renderScreen();
    await screen.findByRole('form', { name: 'Submissions settings' });
    await user.click(within(form()).getByRole('switch', { name: 'Developers can send games' }));
    await user.click(within(form()).getByRole('checkbox', { name: 'Custom' }));
    await user.clear(zipBox());
    await user.type(zipBox(), '800');
    await user.click(within(form()).getByRole('button', { name: 'Save' }));
    expect(
      await screen.findByText(
        'Submissions settings saved. The website updates within a few seconds.',
      ),
    ).toBeDefined();
    expect(api.saveSubmissionsSettings).toHaveBeenCalledWith({
      values: {
        ...SETTINGS_DEFAULTS.submissions,
        isOpen: false,
        allowedGameTypes: [...SETTINGS_DEFAULTS.submissions.allowedGameTypes, 'CUSTOM'],
        maxZipSizeMb: 800,
      },
      updatedAt: LOADED_AT,
    });
    await waitFor(() => {
      expect(textOf(status())).toContain('Submissions are closed: the switch is off.');
    });
  });

  it('needs one game type and keeps the numbers in range, sending nothing', async () => {
    const user = renderScreen();
    await screen.findByRole('form', { name: 'Submissions settings' });
    for (const checkbox of within(form()).getAllByRole('checkbox')) {
      if (checkbox instanceof HTMLInputElement && checkbox.checked) {
        await user.click(checkbox);
      }
    }
    await user.clear(zipBox());
    await user.type(zipBox(), '6000');
    await user.click(within(form()).getByRole('button', { name: 'Save' }));
    expect(await within(form()).findByText('Allow at least one game type.')).toBeDefined();
    expect(within(form()).getByText('Use a number from 1 to 5,000.')).toBeDefined();
    expect(api.saveSubmissionsSettings).not.toHaveBeenCalled();
  });
});
