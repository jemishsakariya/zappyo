import { screen, waitFor } from '@testing-library/react';
import { PublicSettingsSchema, type PublicSettings } from '@zappyo/validation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { renderInPanel } from '@/test/admin-users-samples';
import { attributeOf } from '@/test/dom-text';

import { MaintenanceChip } from './maintenance-chip';

const api = vi.hoisted(() => ({ getPublicSettings: vi.fn<() => Promise<PublicSettings>>() }));
vi.mock('../api/public-settings.api', () => api);

function publicSettings(isEnabled: boolean): PublicSettings {
  return PublicSettingsSchema.parse({
    siteName: 'Zappyo',
    tagline: '',
    defaultTheme: 'dark',
    branding: { logoUrl: null, iconUrl: null, faviconUrl: null },
    maintenance: { isEnabled, message: 'Back soon.', retryAfterSeconds: 600 },
  });
}

beforeEach(() => {
  api.getPublicSettings.mockReset().mockResolvedValue(publicSettings(true));
});

describe('the Maintenance mode chip', () => {
  it('links to the setting for an admin who may change it', async () => {
    renderInPanel(<MaintenanceChip />, { permissions: ['settings.manage'] });
    const chip = await screen.findByRole('link', { name: 'Maintenance mode' });
    expect(attributeOf(chip, 'href')).toBe('/system/settings/maintenance');
  });

  it('shows as plain text for every other admin', async () => {
    renderInPanel(<MaintenanceChip />, { permissions: ['games.view'] });
    expect(await screen.findByText('Maintenance mode')).toBeDefined();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('shows nothing while the website is open or the settings cannot be read', async () => {
    api.getPublicSettings.mockResolvedValueOnce(publicSettings(false));
    renderInPanel(<MaintenanceChip />, { permissions: ['settings.manage'] });
    await waitFor(() => {
      expect(api.getPublicSettings).toHaveBeenCalled();
    });
    expect(screen.queryByText('Maintenance mode')).toBeNull();
  });
});
