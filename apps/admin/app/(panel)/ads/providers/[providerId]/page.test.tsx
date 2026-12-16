import { isValidElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { AdProviderSettingsScreen } from '@/features/ads';

import AdProviderSettingsPage, { metadata } from './page';

const permissions = vi.hoisted(() => ({
  requirePermission: vi.fn<(rule: string) => Promise<void>>(),
}));
vi.mock('@/lib/permissions.server', () => permissions);

const params = Promise.resolve({ providerId: 'provider-1' });

describe('the /ads/providers/[providerId] page', () => {
  it('is gated by ads.manage before anything is drawn', async () => {
    permissions.requirePermission.mockRejectedValueOnce(new Error('NEXT_REDIRECT'));
    await expect(AdProviderSettingsPage({ params })).rejects.toThrow('NEXT_REDIRECT');
    expect(permissions.requirePermission).toHaveBeenCalledWith('ads.manage');
  });

  it('draws the settings of the provider in the address', async () => {
    permissions.requirePermission.mockResolvedValueOnce(undefined);
    const page = await AdProviderSettingsPage({ params });
    expect(isValidElement(page) && page.type === AdProviderSettingsScreen).toBe(true);
    expect(isValidElement<{ providerId: string }>(page) && page.props.providerId).toBe(
      'provider-1',
    );
    expect(metadata.title).toBe('Ad provider settings');
  });
});
