import { isValidElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { AuditLogScreen } from '@/features/audit-logs';
import { FailedUploadsScreen, JobsScreen } from '@/features/jobs';
import { FeatureFlagsScreen, StorageScreen } from '@/features/settings';

import AuditLogPage, { metadata as auditMetadata } from './audit-log/page';
import FeatureFlagsPage, { metadata as flagsMetadata } from './feature-flags/page';
import FailedUploadsPage, { metadata as failedMetadata } from './jobs/failed-uploads/page';
import JobsPage, { metadata as jobsMetadata } from './jobs/page';
import StoragePage, { metadata as storageMetadata } from './storage/page';

const permissions = vi.hoisted(() => ({
  requirePermission: vi.fn<(rule: string) => Promise<void>>(),
}));
vi.mock('@/lib/permissions.server', () => permissions);

const PAGES = [
  [
    '/system/audit-log',
    AuditLogPage,
    AuditLogScreen,
    'audit-logs.view',
    auditMetadata,
    'Audit log',
  ],
  [
    '/system/feature-flags',
    FeatureFlagsPage,
    FeatureFlagsScreen,
    'settings.manage',
    flagsMetadata,
    'Feature flags',
  ],
  ['/system/jobs', JobsPage, JobsScreen, 'games.view', jobsMetadata, 'Jobs'],
  [
    '/system/jobs/failed-uploads',
    FailedUploadsPage,
    FailedUploadsScreen,
    'games.view',
    failedMetadata,
    'Failed uploads',
  ],
  ['/system/storage', StoragePage, StorageScreen, 'settings.manage', storageMetadata, 'Storage'],
] as const;

describe('the Phase 7 system pages (P7-AD-06 to P7-AD-10)', () => {
  it.each(PAGES)(
    '%s is gated by its permission before anything is drawn',
    async (_path, Page, _Screen, permission) => {
      permissions.requirePermission.mockReset().mockRejectedValueOnce(new Error('NEXT_REDIRECT'));
      await expect(Page()).rejects.toThrow('NEXT_REDIRECT');
      expect(permissions.requirePermission).toHaveBeenCalledWith(permission);
    },
  );

  it.each(PAGES)(
    '%s draws its screen with its title',
    async (_path, Page, Screen, _permission, metadata, title) => {
      permissions.requirePermission.mockReset().mockResolvedValueOnce(undefined);
      const page = await Page();
      expect(isValidElement(page) && page.type === Screen).toBe(true);
      expect(metadata.title).toBe(title);
    },
  );
});
