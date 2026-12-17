import { House, Tag, Users } from 'lucide-react';
import { describe, expect, it } from 'vitest';

import {
  NAVIGATION,
  activeItem,
  isActiveItem,
  visibleNavigation,
  type NavigationGroup,
} from './navigation';

const GROUPS: NavigationGroup[] = [
  {
    title: null,
    items: [
      {
        label: 'Dashboard',
        href: '/',
        icon: House,
        permission: 'dashboard.view',
        description: 'x',
      },
    ],
  },
  {
    title: 'Catalogue',
    items: [
      { label: 'Tags', href: '/tags', icon: Tag, permission: 'tags.manage', description: 'x' },
    ],
  },
  {
    title: 'System',
    items: [
      {
        label: 'Admin users',
        href: '/system/admin-users',
        icon: Users,
        permission: 'admin-users.manage',
        description: 'x',
      },
      {
        label: 'Audit log',
        href: '/system/audit-log',
        icon: Users,
        permission: 'audit-logs.view',
        description: 'x',
      },
    ],
  },
];

describe('visibleNavigation', () => {
  it('removes the items an admin may not see, and the groups left empty', () => {
    const visible = visibleNavigation(GROUPS, ['dashboard.view', 'audit-logs.view']);
    expect(visible.map((group) => group.title)).toEqual([null, 'System']);
    expect(visible[1]?.items.map((item) => item.label)).toEqual(['Audit log']);
  });

  it('shows nothing to an admin with no permissions', () => {
    expect(visibleNavigation(GROUPS, [])).toEqual([]);
  });

  it('gives each item to its permission: system items to admin-users.manage and settings.manage, Media to media.manage, Categories to categories.manage, Tags to tags.manage, Games to games.view, Homepage to homepage.manage, Collections to collections.manage', () => {
    const labels = (permissions: Parameters<typeof visibleNavigation>[1]): string[] =>
      visibleNavigation(NAVIGATION, permissions).flatMap((group) =>
        group.items.map((item) => item.label),
      );
    expect(labels(['dashboard.view'])).toEqual(['Dashboard']);
    expect(labels(['dashboard.view', 'admin-users.manage'])).toEqual([
      'Dashboard',
      'Admin users',
      'Roles',
    ]);
    expect(labels(['dashboard.view', 'settings.manage'])).toEqual([
      'Dashboard',
      'Settings',
      'Feature flags',
      'Storage',
    ]);
    expect(labels(['dashboard.view', 'analytics.view', 'audit-logs.view'])).toEqual([
      'Dashboard',
      'Analytics',
      'Audit log',
    ]);
    expect(labels(['dashboard.view', 'seo.manage'])).toEqual([
      'Dashboard',
      'SEO settings',
      'Robots and sitemap',
      'Missing metadata',
      'Broken links',
    ]);
    expect(labels(['dashboard.view', 'redirects.manage'])).toEqual(['Dashboard', 'Redirects']);
    expect(labels(['dashboard.view', 'admin-users.manage', 'settings.manage'])).toEqual([
      'Dashboard',
      'Admin users',
      'Roles',
      'Settings',
      'Feature flags',
      'Storage',
    ]);
    expect(labels(['dashboard.view', 'media.manage'])).toEqual(['Dashboard', 'Media']);
    expect(labels(['dashboard.view', 'categories.manage'])).toEqual(['Dashboard', 'Categories']);
    expect(labels(['dashboard.view', 'tags.manage'])).toEqual(['Dashboard', 'Tags']);
    expect(labels(['dashboard.view', 'games.view'])).toEqual(['Dashboard', 'Games', 'Jobs']);
    expect(labels(['dashboard.view', 'homepage.manage'])).toEqual(['Dashboard', 'Homepage']);
    expect(labels(['dashboard.view', 'pages.manage'])).toEqual(['Dashboard', 'Pages']);
    expect(labels(['dashboard.view', 'blog.manage'])).toEqual([
      'Dashboard',
      'Blog posts',
      'Blog categories',
      'Blog tags',
      'Blog authors',
    ]);
    expect(labels(['dashboard.view', 'collections.manage'])).toEqual(['Dashboard', 'Collections']);
    expect(labels(['dashboard.view', 'faqs.manage'])).toEqual(['Dashboard', 'FAQs']);
    expect(labels(['dashboard.view', 'navigation.manage'])).toEqual(['Dashboard', 'Navigation']);
    expect(labels(['dashboard.view', 'ads.view'])).toEqual([
      'Dashboard',
      'Ads overview',
      'Ad providers',
      'Placements',
      'Ad units',
      'Campaigns',
      'Ad reports',
    ]);
    expect(labels(['ads.manage'])).toEqual(['Ad rules', 'ads.txt', 'Consent']);
    expect(labels(['submissions.view'])).toEqual(['Submissions', 'Developers']);
    expect(labels(['contact.manage'])).toEqual(['Contact messages']);
    expect(labels(['reports.manage'])).toEqual(['Game reports']);
    expect(
      labels(['submissions.view', 'contact.manage', 'reports.manage', 'pages.manage']),
    ).toEqual(['Submissions', 'Developers', 'Pages', 'Contact messages', 'Game reports']);
    expect(
      labels(['dashboard.view', 'categories.manage', 'tags.manage', 'media.manage', 'games.view']),
    ).toEqual(['Dashboard', 'Games', 'Categories', 'Tags', 'Media', 'Jobs']);
  });
});

describe('the inbox counts of the sidebar (P6-AD-08)', () => {
  it('gives each count to the item of its list', () => {
    const counted = NAVIGATION.flatMap((group) => group.items)
      .filter((item) => item.count !== undefined)
      .map((item) => [item.label, item.count]);
    expect(counted).toEqual([
      ['Submissions', 'submissionsPendingReview'],
      ['Contact messages', 'contactOpen'],
      ['Game reports', 'gameReportsOpen'],
    ]);
  });
});

describe('isActiveItem and activeItem', () => {
  it('matches the page and the pages under it, and the dashboard only at /', () => {
    expect(isActiveItem('/system/admin-users', '/system/admin-users')).toBe(true);
    expect(isActiveItem('/system/admin-users/new', '/system/admin-users')).toBe(true);
    expect(isActiveItem('/system/admin-users-old', '/system/admin-users')).toBe(false);
    expect(isActiveItem('/', '/')).toBe(true);
    expect(isActiveItem('/tags', '/')).toBe(false);
  });

  it('finds the item a page belongs to', () => {
    expect(activeItem(GROUPS, '/system/admin-users/abc')?.label).toBe('Admin users');
    expect(activeItem(GROUPS, '/account')).toBeNull();
  });

  it('gives a page to the item with the longest matching address, not to the overview above it', () => {
    expect(activeItem(NAVIGATION, '/ads')?.label).toBe('Ads overview');
    expect(activeItem(NAVIGATION, '/ads/providers')?.label).toBe('Ad providers');
    expect(activeItem(NAVIGATION, '/ads/providers/p1')?.label).toBe('Ad providers');
    expect(activeItem(NAVIGATION, '/ads/ads-txt')?.label).toBe('ads.txt');
    expect(activeItem(NAVIGATION, '/developers/d1')?.label).toBe('Developers');
    expect(activeItem(NAVIGATION, '/inbox/contact')?.label).toBe('Contact messages');
  });
});
