import { describe, expect, it, vi } from 'vitest';

import { FaqsScreen } from '@/features/faqs';
import type { PermissionRule } from '@/lib/permissions';

import FaqsPage, { metadata } from './page';

const permissions = vi.hoisted(() => ({
  requirePermission: vi.fn<(rule: PermissionRule) => Promise<void>>(),
}));
vi.mock('@/lib/permissions.server', () => permissions);

describe('the /faqs route', () => {
  it('is gated by faqs.manage before anything is drawn', async () => {
    permissions.requirePermission.mockReset().mockRejectedValueOnce(new Error('NEXT_REDIRECT'));
    await expect(FaqsPage()).rejects.toThrow('NEXT_REDIRECT');
    expect(permissions.requirePermission).toHaveBeenCalledWith('faqs.manage');
  });

  it('draws the FAQ groups screen', async () => {
    permissions.requirePermission.mockReset().mockResolvedValue(undefined);
    expect((await FaqsPage()).type).toBe(FaqsScreen);
    expect(metadata.title).toBe('FAQs');
  });
});
