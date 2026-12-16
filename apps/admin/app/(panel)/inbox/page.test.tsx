import { describe, expect, it, vi } from 'vitest';

import { ContactInboxScreen } from '@/features/contact';
import { GameReportsInboxScreen } from '@/features/game-reports';
import type { PermissionRule } from '@/lib/permissions';

import ContactInboxPage, { metadata as contactMetadata } from './contact/page';
import GameReportsInboxPage, { metadata as reportsMetadata } from './game-reports/page';

const permissions = vi.hoisted(() => ({
  requirePermission: vi.fn<(rule: PermissionRule) => Promise<void>>(),
}));
vi.mock('@/lib/permissions.server', () => permissions);

describe('the inbox routes', () => {
  it('gate the contact inbox by contact.manage before anything is drawn', async () => {
    permissions.requirePermission.mockReset().mockRejectedValueOnce(new Error('NEXT_REDIRECT'));
    await expect(ContactInboxPage()).rejects.toThrow('NEXT_REDIRECT');
    expect(permissions.requirePermission).toHaveBeenCalledWith('contact.manage');
  });

  it('gate the game reports inbox by reports.manage before anything is drawn', async () => {
    permissions.requirePermission.mockReset().mockRejectedValueOnce(new Error('NEXT_REDIRECT'));
    await expect(GameReportsInboxPage()).rejects.toThrow('NEXT_REDIRECT');
    expect(permissions.requirePermission).toHaveBeenCalledWith('reports.manage');
  });

  it('draw each inbox', async () => {
    permissions.requirePermission.mockReset().mockResolvedValue(undefined);
    expect((await ContactInboxPage()).type).toBe(ContactInboxScreen);
    expect(contactMetadata.title).toBe('Contact messages');
    expect((await GameReportsInboxPage()).type).toBe(GameReportsInboxScreen);
    expect(reportsMetadata.title).toBe('Game reports');
  });
});
