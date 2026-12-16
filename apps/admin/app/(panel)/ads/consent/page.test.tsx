import { describe, expect, it, vi } from 'vitest';

import { AdConsentScreen } from '@/features/ads';

import AdConsentPage, { metadata } from './page';

const permissions = vi.hoisted(() => ({
  requirePermission: vi.fn<(rule: string) => Promise<void>>(),
}));
vi.mock('@/lib/permissions.server', () => permissions);

describe('the /ads/consent page', () => {
  it('is gated by ads.manage before anything is drawn', async () => {
    permissions.requirePermission.mockRejectedValueOnce(new Error('NEXT_REDIRECT'));
    await expect(AdConsentPage()).rejects.toThrow('NEXT_REDIRECT');
    expect(permissions.requirePermission).toHaveBeenCalledWith('ads.manage');
  });

  it('draws the consent settings', async () => {
    permissions.requirePermission.mockResolvedValueOnce(undefined);
    const page = await AdConsentPage();
    expect(page.type).toBe(AdConsentScreen);
    expect(metadata.title).toBe('Consent');
  });
});
