import { screen, waitFor, within } from '@testing-library/react';
import {
  EmailSettingsSchema,
  SETTINGS_DEFAULTS,
  type SaveSettingsBody,
  type SendTestEmailBody,
} from '@zappyo/validation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { toast } from '@/components/feedback/toast-store';
import { ApiError } from '@/services/api-error';
import { renderInPanel } from '@/test/admin-users-samples';
import { attributeOf, textOf } from '@/test/dom-text';

import type { EmailSettingsGroup } from '../lib/email-settings';
import { EmailSettingsScreen } from './email-settings-screen';

const api = vi.hoisted(() => ({
  getGamesSettings: vi.fn(),
  saveGamesSettings: vi.fn(),
  getRegistrationSettings: vi.fn(),
  saveRegistrationSettings: vi.fn(),
  getPlayerSettings: vi.fn(),
  savePlayerSettings: vi.fn(),
  getSubmissionsSettings: vi.fn(),
  saveSubmissionsSettings: vi.fn(),
  getEmailSettings: vi.fn<() => Promise<EmailSettingsGroup>>(),
  saveEmailSettings: vi.fn<(body: SaveSettingsBody) => Promise<EmailSettingsGroup>>(),
  sendTestEmail: vi.fn<(body: SendTestEmailBody) => Promise<void>>(),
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

const SAVED_AT = '2026-12-16T10:00:00.000Z';

function renderScreen(): ReturnType<typeof renderInPanel> {
  return renderInPanel(<EmailSettingsScreen />, { permissions: ['settings.manage'] });
}

const form = () => screen.getByRole('form', { name: 'Email settings' });
const testForm = () => screen.getByRole('form', { name: 'Send a test email' });
const testFormSection = () => screen.getByRole('region', { name: 'Send a test email' });
const staffBox = () =>
  within(form()).getByRole('textbox', { name: /Staff notification addresses/ });

beforeEach(() => {
  toast.clear();
  api.getEmailSettings.mockReset().mockResolvedValue({
    values: { ...SETTINGS_DEFAULTS.email, staffNotificationAddresses: ['team@zappyo.test'] },
    updatedAt: null,
  });
  api.saveEmailSettings
    .mockReset()
    .mockImplementation((body) =>
      Promise.resolve({ values: EmailSettingsSchema.parse(body.values), updatedAt: SAVED_AT }),
    );
  api.sendTestEmail.mockReset().mockResolvedValue(undefined);
});

describe('the email settings screen', () => {
  it('shows a loading state, then the sender and the staff addresses one per line', async () => {
    renderScreen();
    expect(screen.getByText('Loading the email settings')).toBeDefined();
    await screen.findByRole('form', { name: 'Email settings' });
    expect(within(form()).getByRole('textbox', { name: /Sender name/ })).toHaveProperty(
      'value',
      'Zappyo',
    );
    expect(staffBox()).toHaveProperty('value', 'team@zappyo.test');
    const nav = screen.getByRole('navigation', { name: 'Settings sections' });
    expect(attributeOf(within(nav).getByRole('link', { name: 'Email' }), 'aria-current')).toBe(
      'page',
    );
  });

  it('saves the whole group, the addresses as a list', async () => {
    const user = renderScreen();
    await screen.findByRole('form', { name: 'Email settings' });
    await user.type(staffBox(), '\nOps@Zappyo.test');
    await user.type(
      within(form()).getByRole('textbox', { name: /Reply-To address/ }),
      'help@zappyo.test',
    );
    await user.click(within(form()).getByRole('button', { name: 'Save' }));
    expect(
      await screen.findByText('Email settings saved. The next email uses them.'),
    ).toBeDefined();
    expect(api.saveEmailSettings).toHaveBeenCalledWith({
      values: {
        senderName: 'Zappyo',
        replyToAddress: 'help@zappyo.test',
        staffNotificationAddresses: ['team@zappyo.test', 'ops@zappyo.test'],
      },
      updatedAt: null,
    });
  });

  it('refuses a wrong address and names its line, sending nothing', async () => {
    const user = renderScreen();
    await screen.findByRole('form', { name: 'Email settings' });
    await user.type(staffBox(), '\nnot an address');
    await user.type(within(form()).getByRole('textbox', { name: /Reply-To address/ }), 'nobody');
    await user.click(within(form()).getByRole('button', { name: 'Save' }));
    expect(
      await within(form()).findByText('Line 2: use an email address such as team@example.com.'),
    ).toBeDefined();
    expect(
      attributeOf(
        within(form()).getByRole('textbox', { name: /Reply-To address/ }),
        'aria-invalid',
      ),
    ).toBe('true');
    expect(api.saveEmailSettings).not.toHaveBeenCalled();
  });

  it('sends a test email to the admin’s own address when the box is empty', async () => {
    const user = renderScreen();
    await screen.findByRole('form', { name: 'Email settings' });
    expect(textOf(testForm())).toContain('ada@zappyo.games');
    await user.click(within(testForm()).getByRole('button', { name: 'Send a test email' }));
    await waitFor(() => {
      expect(api.sendTestEmail).toHaveBeenCalledWith({});
    });
    expect(
      await screen.findByText(
        'Test email queued for ada@zappyo.games. It usually arrives within a minute.',
      ),
    ).toBeDefined();
  });

  it('sends a test email to the address given, and refuses a wrong one first', async () => {
    const user = renderScreen();
    const box = within(testForm()).getByRole('textbox', { name: /Send to/ });
    await user.type(box, 'wrong');
    await user.click(within(testForm()).getByRole('button', { name: 'Send a test email' }));
    expect(
      await within(testForm()).findByText(
        'Use an email address such as team@example.com, or leave it empty.',
      ),
    ).toBeDefined();
    expect(attributeOf(box, 'aria-invalid')).toBe('true');
    expect(api.sendTestEmail).not.toHaveBeenCalled();
    await user.clear(box);
    await user.type(box, 'Me@Zappyo.test');
    await user.click(within(testForm()).getByRole('button', { name: 'Send a test email' }));
    await waitFor(() => {
      expect(api.sendTestEmail).toHaveBeenCalledWith({ to: 'me@zappyo.test' });
    });
    expect(await screen.findByText(/^Test email queued for me@zappyo.test/)).toBeDefined();
  });

  it('shows why a test email could not be queued, with the request id', async () => {
    api.sendTestEmail.mockRejectedValue(
      new ApiError({
        status: 503,
        code: 'SERVICE_UNAVAILABLE',
        message: 'Email is not set up.',
        requestId: 'req-8',
      }),
    );
    const user = renderScreen();
    await user.click(within(testForm()).getByRole('button', { name: 'Send a test email' }));
    expect(await within(testFormSection()).findByText(/req-8/)).toBeDefined();
    expect(screen.queryByText(/^Test email queued/)).toBeNull();
  });
});
