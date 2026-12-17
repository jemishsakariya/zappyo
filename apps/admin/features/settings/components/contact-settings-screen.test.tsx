import { screen, within } from '@testing-library/react';
import {
  ContactSettingsSchema,
  SETTINGS_DEFAULTS,
  type SaveSettingsBody,
} from '@zappyo/validation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { toast } from '@/components/feedback/toast-store';
import { renderInPanel } from '@/test/admin-users-samples';
import { attributeOf, textOf } from '@/test/dom-text';

import type { ContactSettingsGroup } from '../lib/contact-settings';
import { ContactSettingsScreen } from './contact-settings-screen';

const api = vi.hoisted(() => ({
  getGamesSettings: vi.fn(),
  saveGamesSettings: vi.fn(),
  getRegistrationSettings: vi.fn(),
  saveRegistrationSettings: vi.fn(),
  getPlayerSettings: vi.fn(),
  savePlayerSettings: vi.fn(),
  getSubmissionsSettings: vi.fn(),
  saveSubmissionsSettings: vi.fn(),
  getEmailSettings: vi.fn(),
  saveEmailSettings: vi.fn(),
  sendTestEmail: vi.fn(),
  getContactSettings: vi.fn<() => Promise<ContactSettingsGroup>>(),
  saveContactSettings: vi.fn<(body: SaveSettingsBody) => Promise<ContactSettingsGroup>>(),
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

function renderScreen(): ReturnType<typeof renderInPanel> {
  return renderInPanel(<ContactSettingsScreen />, { permissions: ['settings.manage'] });
}

const form = () => screen.getByRole('form', { name: 'Contact form settings' });
const labelBox = (index: number) =>
  within(form()).getByRole('textbox', { name: `Inquiry type ${String(index)} label` });

beforeEach(() => {
  toast.clear();
  api.getContactSettings.mockReset().mockResolvedValue({
    values: {
      inquiryTypes: [
        { key: 'GENERAL', label: 'General question' },
        { key: 'ADVERTISING', label: 'Advertising' },
        { key: 'OTHER', label: 'Other' },
      ],
    },
    updatedAt: LOADED_AT,
  });
  api.saveContactSettings.mockReset().mockImplementation((body) =>
    Promise.resolve({
      values: ContactSettingsSchema.parse(body.values),
      updatedAt: '2026-12-16T10:00:00.000Z',
    }),
  );
});

describe('the contact form settings screen', () => {
  it('shows a loading state, then the inquiry types in order with their kept keys', async () => {
    renderScreen();
    expect(screen.getByText('Loading the contact form settings')).toBeDefined();
    await screen.findByRole('form', { name: 'Contact form settings' });
    expect(labelBox(1)).toHaveProperty('value', 'General question');
    expect(labelBox(3)).toHaveProperty('value', 'Other');
    // A saved type's key is text, not a box: messages already sent point to it.
    expect(within(form()).queryByRole('textbox', { name: 'Inquiry type 1 key' })).toBeNull();
    expect(textOf(form())).toContain('Inquiry type 1 key: GENERAL');
    expect(textOf(form())).toContain('3 of 20');
    const nav = screen.getByRole('navigation', { name: 'Settings sections' });
    expect(
      attributeOf(within(nav).getByRole('link', { name: 'Contact form' }), 'aria-current'),
    ).toBe('page');
  });

  it('renames, reorders, removes and adds types, and saves them in their new order', async () => {
    const user = renderScreen();
    await screen.findByRole('form', { name: 'Contact form settings' });
    await user.clear(labelBox(2));
    await user.type(labelBox(2), 'Ads and sponsorship');
    await user.click(within(form()).getByRole('button', { name: 'Move Ads and sponsorship up' }));
    await user.click(within(form()).getByRole('button', { name: 'Remove Other' }));
    await user.click(within(form()).getByRole('button', { name: 'Add an inquiry type' }));
    expect(document.activeElement).toBe(labelBox(3));
    await user.type(labelBox(3), 'Bug reports');
    expect(
      attributeOf(
        within(form()).getByRole('textbox', { name: 'Inquiry type 3 key' }),
        'placeholder',
      ),
    ).toBe('BUG_REPORTS');
    await user.click(within(form()).getByRole('button', { name: 'Save' }));
    expect(
      await screen.findByText(
        'Contact form settings saved. The website updates within a few seconds.',
      ),
    ).toBeDefined();
    expect(api.saveContactSettings).toHaveBeenCalledWith({
      values: {
        inquiryTypes: [
          { key: 'ADVERTISING', label: 'Ads and sponsorship' },
          { key: 'GENERAL', label: 'General question' },
          { key: 'BUG_REPORTS', label: 'Bug reports' },
        ],
      },
      updatedAt: LOADED_AT,
    });
  });

  it('refuses a key used twice and an empty label, on their rows, sending nothing', async () => {
    const user = renderScreen();
    await screen.findByRole('form', { name: 'Contact form settings' });
    await user.click(within(form()).getByRole('button', { name: 'Add an inquiry type' }));
    await user.type(labelBox(4), 'More');
    const key = within(form()).getByRole('textbox', { name: 'Inquiry type 4 key' });
    await user.type(key, 'general');
    await user.clear(labelBox(1));
    await user.click(within(form()).getByRole('button', { name: 'Save' }));
    expect(
      await within(form()).findByText('The key GENERAL is used twice. Each key may appear once.'),
    ).toBeDefined();
    expect(attributeOf(key, 'aria-invalid')).toBe('true');
    expect(within(form()).getByText('Enter a label.')).toBeDefined();
    expect(attributeOf(labelBox(1), 'aria-invalid')).toBe('true');
    expect(api.saveContactSettings).not.toHaveBeenCalled();
  });

  it('keeps the last type: it cannot be removed', async () => {
    api.getContactSettings.mockResolvedValue({
      values: {
        inquiryTypes: [
          SETTINGS_DEFAULTS.contact.inquiryTypes[0] ?? { key: 'GENERAL', label: 'General' },
        ],
      },
      updatedAt: LOADED_AT,
    });
    renderScreen();
    await screen.findByRole('form', { name: 'Contact form settings' });
    expect(within(form()).getByRole('button', { name: /^Remove / })).toHaveProperty(
      'disabled',
      true,
    );
  });
});
