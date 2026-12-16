import { describe, expect, it, vi } from 'vitest';

import { MissingMetadataScreen } from '@/features/seo';

import MissingMetadataPage, { metadata } from './page';

const permissions = vi.hoisted(() => ({
  requirePermission: vi.fn<(rule: string) => Promise<void>>(),
}));
vi.mock('@/lib/permissions.server', () => permissions);

describe('the /seo/missing-metadata page', () => {
  it('is gated by seo.manage before anything is drawn', async () => {
    permissions.requirePermission.mockRejectedValueOnce(new Error('NEXT_REDIRECT'));
    await expect(MissingMetadataPage()).rejects.toThrow('NEXT_REDIRECT');
    expect(permissions.requirePermission).toHaveBeenCalledWith('seo.manage');
  });

  it('draws the missing metadata report for an admin who may manage SEO', async () => {
    permissions.requirePermission.mockResolvedValueOnce(undefined);
    const page = await MissingMetadataPage();
    expect(page.type).toBe(MissingMetadataScreen);
    expect(metadata.title).toBe('Missing metadata');
  });
});
