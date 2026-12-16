import { Children, isValidElement, type ReactElement, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { PageBreadcrumbs } from '@/components/layout/breadcrumbs';
import {
  ContactSettingsScreen,
  EmailSettingsScreen,
  SubmissionsSettingsScreen,
} from '@/features/settings';

import ContactSettingsPage, { metadata as contactMetadata } from './contact/page';
import EmailSettingsPage, { metadata as emailMetadata } from './email/page';
import SubmissionsSettingsPage, { metadata as submissionsMetadata } from './submissions/page';

const permissions = vi.hoisted(() => ({
  requirePermission: vi.fn<(rule: string) => Promise<void>>(),
}));
vi.mock('@/lib/permissions.server', () => permissions);

const PAGES = [
  [
    'submissions',
    SubmissionsSettingsPage,
    SubmissionsSettingsScreen,
    'Submissions',
    submissionsMetadata,
    'Submissions settings',
  ],
  ['email', EmailSettingsPage, EmailSettingsScreen, 'Email', emailMetadata, 'Email settings'],
  [
    'contact',
    ContactSettingsPage,
    ContactSettingsScreen,
    'Contact form',
    contactMetadata,
    'Contact form settings',
  ],
] as const;

describe('the Phase 6 settings pages (P6-AD-10)', () => {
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
