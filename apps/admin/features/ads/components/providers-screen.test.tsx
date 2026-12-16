import { screen, waitFor, within } from '@testing-library/react';
import type { AdminAdProvider, AdProviderCheck, UpdateAdProviderBody } from '@zappyo/validation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { currentToasts, toast } from '@/components/feedback/toast-store';
import { BreadcrumbsProvider } from '@/components/layout/breadcrumbs';
import { renderInPanel } from '@/test/admin-users-samples';
import { AD_IDS, sampleAdProvider, sampleAdProviders } from '@/test/ads-samples';

import { AdProviderSettingsScreen } from './provider-settings-screen';
import { AdProvidersScreen } from './providers-screen';

const api = vi.hoisted(() => ({
  listAdProviders: vi.fn<() => Promise<AdminAdProvider[]>>(),
  updateAdProvider:
    vi.fn<(providerId: string, body: UpdateAdProviderBody) => Promise<AdminAdProvider>>(),
  testAdProviderConnection: vi.fn<(providerId: string) => Promise<AdProviderCheck>>(),
}));
vi.mock('../api/ads.api', () => api);
vi.mock('next/navigation', () => import('@/test/memory-router'));

const PUBLISHER_ID = 'ca-pub-1234567890123456';
const SAVED_AT = '2026-12-16T10:00:00.000Z';

beforeEach(() => {
  toast.clear();
  api.listAdProviders.mockReset().mockResolvedValue(sampleAdProviders());
  api.updateAdProvider.mockReset().mockImplementation((providerId, body) => {
    const before = sampleAdProviders().find((provider) => provider.id === providerId);
    return Promise.resolve(
      sampleAdProvider({
        ...before,
        ...(body.isEnabled === undefined ? {} : { isEnabled: body.isEnabled }),
        ...(body.publicConfig === undefined
          ? {}
          : { publicConfig: body.publicConfig, missingFields: [] }),
        ...(body.secrets === undefined
          ? {}
          : { secrets: { reportingRefreshToken: { isSet: true } } }),
        updatedAt: SAVED_AT,
      }),
    );
  });
  api.testAdProviderConnection.mockReset().mockResolvedValue({
    connectionStatus: 'PROBLEM',
    connectionMessage: 'Fill in the publisher id.',
    lastCheckedAt: SAVED_AT,
  });
});

const card = (name: string) => screen.getByRole('listitem', { name });

describe('the ad providers', () => {
  it('lists the three providers with their approval note, and no switch for a viewer', async () => {
    renderInPanel(<AdProvidersScreen />, { permissions: ['ads.view'] });
    await screen.findByRole('heading', { name: 'AdSense display' });
    expect(
      screen.getAllByRole('listitem').map((item) => item.getAttribute('aria-labelledby')),
    ).toHaveLength(3);
    expect(within(card('AdSense display')).getByText('Needs approval.')).toBeDefined();
    expect(within(card('Internal promotions')).queryByText('Needs approval.')).toBeNull();
    expect(screen.queryByRole('switch')).toBeNull();
    expect(screen.queryByRole('link', { name: /Settings of/ })).toBeNull();
  });

  it('refuses to turn on a provider with missing fields, naming them, without asking the API', async () => {
    const user = renderInPanel(<AdProvidersScreen />, { permissions: ['ads.view', 'ads.manage'] });
    await screen.findByRole('heading', { name: 'AdSense display' });
    await user.click(within(card('AdSense display')).getByRole('switch', { name: 'Turned on' }));
    expect(within(card('AdSense display')).getByRole('alert').textContent).toBe(
      'Fill in the publisher id first: the provider cannot be turned on without it.',
    );
    expect(api.updateAdProvider).not.toHaveBeenCalled();
  });

  it('turns a provider off, and checks its configuration', async () => {
    const user = renderInPanel(<AdProvidersScreen />, { permissions: ['ads.view', 'ads.manage'] });
    await screen.findByRole('heading', { name: 'Internal promotions' });
    await user.click(
      within(card('Internal promotions')).getByRole('switch', { name: 'Turned on' }),
    );
    await waitFor(() => {
      expect(api.updateAdProvider).toHaveBeenCalledWith(AD_IDS.internal, {
        isEnabled: false,
        updatedAt: '2026-12-10T10:00:00.000Z',
      });
    });
    await user.click(
      screen.getByRole('button', { name: 'Check configuration of AdSense display' }),
    );
    await waitFor(() => {
      expect(currentToasts().map((item) => item.message)).toContain(
        'AdSense display checked: Fill in the publisher id.',
      );
    });
  });
});

describe('a provider’s settings', () => {
  function renderSettings(provider: AdminAdProvider = sampleAdProvider()) {
    api.listAdProviders.mockResolvedValue([provider]);
    return renderInPanel(
      <BreadcrumbsProvider>
        <AdProviderSettingsScreen providerId={provider.id} />
      </BreadcrumbsProvider>,
      { permissions: ['ads.view', 'ads.manage'] },
    );
  }
  const form = () => screen.getByRole('form', { name: 'AdSense display settings' });

  it('refuses a malformed publisher id', async () => {
    const user = renderSettings();
    await screen.findByRole('form', { name: 'AdSense display settings' });
    await user.type(within(form()).getByRole('textbox', { name: /^Publisher id/ }), 'pub-123');
    await user.click(within(form()).getByRole('button', { name: 'Save' }));
    expect(
      await screen.findByText('Use the publisher id as Google shows it: ca-pub- and 16 digits.'),
    ).toBeDefined();
    expect(api.updateAdProvider).not.toHaveBeenCalled();
  });

  it('refuses switching on while the publisher id is empty', async () => {
    const user = renderSettings();
    await screen.findByRole('form', { name: 'AdSense display settings' });
    await user.click(within(form()).getByRole('switch', { name: 'Turned on' }));
    await user.click(within(form()).getByRole('button', { name: 'Save' }));
    expect(
      await within(form()).findByText(
        'Fill in the publisher id first: the provider cannot be turned on without it.',
      ),
    ).toBeDefined();
    expect(api.updateAdProvider).not.toHaveBeenCalled();
  });

  it('shows a saved secret as Saved with Replace only, and sends a secret only when replaced', async () => {
    const provider = sampleAdProvider({
      publicConfig: { publisherId: PUBLISHER_ID },
      missingFields: [],
      secrets: { reportingRefreshToken: { isSet: true } },
    });
    // Each save answers a new version, as the API does.
    const versions = [SAVED_AT, '2026-12-16T11:00:00.000Z'];
    api.updateAdProvider.mockImplementation((_providerId, body) =>
      Promise.resolve({
        ...provider,
        isEnabled: body.isEnabled ?? false,
        updatedAt: versions.shift() ?? SAVED_AT,
      }),
    );
    const user = renderSettings(provider);
    await screen.findByRole('form', { name: 'AdSense display settings' });
    const secret = within(form()).getByRole('group', { name: 'Reporting access token' });
    expect(within(secret).getByText('Saved')).toBeDefined();
    expect(secret.querySelector('input')).toBeNull();

    await user.click(within(form()).getByRole('switch', { name: 'Turned on' }));
    await user.click(within(form()).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(api.updateAdProvider).toHaveBeenCalledTimes(1);
    });
    expect(api.updateAdProvider.mock.calls[0]?.[1]).toEqual({
      isEnabled: true,
      publicConfig: { publisherId: PUBLISHER_ID },
      updatedAt: '2026-12-10T10:00:00.000Z',
    });

    await user.click(
      await within(form()).findByRole('button', { name: 'Replace Reporting access token' }),
    );
    await user.type(within(form()).getByLabelText(/^Reporting access token/), 'refresh-1');
    await user.click(within(form()).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(api.updateAdProvider).toHaveBeenCalledTimes(2);
    });
    expect(api.updateAdProvider.mock.calls[1]?.[1]).toMatchObject({
      secrets: { reportingRefreshToken: 'refresh-1' },
      updatedAt: SAVED_AT,
    });
    // After the save the field shows Saved again, never the value.
    expect(await within(form()).findByText('Saved')).toBeDefined();
    expect(screen.queryByDisplayValue('refresh-1')).toBeNull();
  });
});
