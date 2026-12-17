import { Children, isValidElement, type ReactElement, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { PageBreadcrumbs } from '@/components/layout/breadcrumbs';
import {
  AnalyticsSettingsScreen,
  BrandingSettingsScreen,
  GeneralSettingsScreen,
  MaintenanceSettingsScreen,
  PlayerDefaultsScreen,
  UploadsSettingsScreen,
} from '@/features/settings';

import AnalyticsSettingsPage, { metadata as analyticsMetadata } from './analytics/page';
import BrandingSettingsPage, { metadata as brandingMetadata } from './branding/page';
import GeneralSettingsPage, { metadata as generalMetadata } from './general/page';
import MaintenanceSettingsPage, { metadata as maintenanceMetadata } from './maintenance/page';
import PlayerDefaultsPage, { metadata as playerDefaultsMetadata } from './player-defaults/page';
import UploadsSettingsPage, { metadata as uploadsMetadata } from './uploads/page';

const permissions = vi.hoisted(() => ({
  requirePermission: vi.fn<(rule: string) => Promise<void>>(),
}));
vi.mock('@/lib/permissions.server', () => permissions);

const PAGES = [
  [
    'general',
    GeneralSettingsPage,
    GeneralSettingsScreen,
    'General',
    generalMetadata,
    'General settings',
  ],
  [
    'branding',
    BrandingSettingsPage,
    BrandingSettingsScreen,
    'Branding',
    brandingMetadata,
    'Branding settings',
  ],
  [
    'maintenance',
    MaintenanceSettingsPage,
    MaintenanceSettingsScreen,
    'Maintenance',
    maintenanceMetadata,
    'Maintenance mode',
  ],
  [
    'uploads',
    UploadsSettingsPage,
    UploadsSettingsScreen,
    'Game uploads',
    uploadsMetadata,
    'Game upload settings',
  ],
  [
    'player-defaults',
    PlayerDefaultsPage,
    PlayerDefaultsScreen,
    'Player defaults',
    playerDefaultsMetadata,
    'Player defaults',
  ],
  [
    'analytics',
    AnalyticsSettingsPage,
    AnalyticsSettingsScreen,
    'Analytics',
    analyticsMetadata,
    'Analytics settings',
  ],
] as const;

describe('the Phase 7 settings pages (P7-AD-07)', () => {
  it.each(PAGES)(
    '/system/settings/%s is gated by settings.manage before anything is drawn',
    async (_group, Page) => {
      permissions.requirePermission.mockReset().mockRejectedValueOnce(new Error('NEXT_REDIRECT'));
      await expect(Page()).rejects.toThrow('NEXT_REDIRECT');
      expect(permissions.requirePermission).toHaveBeenCalledWith('settings.manage');
    },
  );

  it.each(PAGES)(
    '/system/settings/%s draws its screen with its breadcrumb and title',
    async (_group, Page, Screen, crumb, metadata, title) => {
      permissions.requirePermission.mockReset().mockResolvedValueOnce(undefined);
      const page: ReactElement<{ children?: ReactNode }> = await Page();
      const parts = Children.toArray(page.props.children).filter(isValidElement);
      const crumbs = parts.find(
        (child): child is ReactElement<{ items: unknown }> => child.type === PageBreadcrumbs,
      );
      expect(crumbs?.props).toEqual({ items: [{ label: crumb }] });
      expect(parts.some((child) => child.type === Screen)).toBe(true);
      expect(metadata.title).toBe(title);
    },
  );
});
