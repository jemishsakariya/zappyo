import type { InboxCounts, PermissionKey } from '@zappyo/validation';
import {
  BadgeDollarSign,
  ChartColumn,
  ChartLine,
  Code,
  FileCheck,
  FileSearch,
  FileText,
  Flag,
  FolderOpen,
  FolderTree,
  Gamepad2,
  HardDrive,
  Hash,
  House,
  Image,
  Inbox,
  LayoutList,
  LayoutTemplate,
  Library,
  ListChecks,
  Menu,
  ListX,
  Mail,
  MessageCircleQuestion,
  Megaphone,
  Newspaper,
  PlugZap,
  RectangleHorizontal,
  ScrollText,
  SearchCheck,
  Settings,
  Signpost,
  ShieldCheck,
  SlidersHorizontal,
  Tags,
  ToggleRight,
  Unlink,
  UserCheck,
  UserPen,
  Users,
  type LucideIcon,
} from 'lucide-react';

import { can } from './permissions';
import { routes } from './routes';

/*
 * The sidebar (kyp/adminpanel/ui-ux.md section 2): groups of items, each with the permission that shows
 * it. Only screens that exist are listed; each phase adds the items of the screens it builds, in the
 * groups the UI/UX doc names (Catalogue, Submissions, Website, SEO, Advertising, Insights, Inbox, System).
 */

export type NavigationItem = {
  readonly label: string;
  readonly href: string;
  readonly icon: LucideIcon;
  /** Shown only to admins with this permission. */
  readonly permission: PermissionKey;
  /** One line for the shortcut card on the dashboard: what the admin does there. */
  readonly description: string;
  /**
   * The count of `GET /v1/admin/inbox-counts` shown as a badge on the item (P6-AD-08): what waits there
   * under the list's default filter.
   */
  readonly count?: keyof InboxCounts;
};

export type NavigationGroup = {
  /** `null` for the items at the top, which have no group title. */
  readonly title: string | null;
  readonly items: readonly NavigationItem[];
};

export const NAVIGATION: readonly NavigationGroup[] = [
  {
    title: null,
    items: [
      {
        label: 'Dashboard',
        href: routes.dashboard(),
        icon: House,
        permission: 'dashboard.view',
        description: 'The welcome page with these shortcuts.',
      },
    ],
  },
  {
    title: 'Catalogue',
    items: [
      {
        label: 'Games',
        href: routes.games(),
        icon: Gamepad2,
        permission: 'games.view',
        description:
          'Find a game, publish, hide or archive many at once, and set the manual order.',
      },
      {
        label: 'Categories',
        href: routes.categories(),
        icon: FolderTree,
        permission: 'categories.manage',
        description: 'Order and nest the categories, hide them or feature them.',
      },
      {
        label: 'Tags',
        href: routes.tags(),
        icon: Tags,
        permission: 'tags.manage',
        description: 'Add and rename tags, merge duplicates and delete unused ones.',
      },
      {
        label: 'Collections',
        href: routes.collections(),
        icon: Library,
        permission: 'collections.manage',
        description: 'Hand-picked lists of games, each with its own page on the website.',
      },
      {
        label: 'Media',
        href: routes.media(),
        icon: Image,
        permission: 'media.manage',
        description: 'Upload images, write their alt text and delete the unused ones.',
      },
    ],
  },
  {
    title: 'Submissions',
    items: [
      {
        label: 'Submissions',
        href: routes.submissions(),
        icon: Inbox,
        permission: 'submissions.view',
        description: 'Games sent by developers: review, preview, approve or ask for changes.',
        count: 'submissionsPendingReview',
      },
      {
        label: 'Developers',
        href: routes.developers(),
        icon: Code,
        permission: 'submissions.view',
        description: 'The developers who sent games, with their submissions, games and notes.',
      },
    ],
  },
  {
    title: 'Website',
    items: [
      {
        label: 'Homepage',
        href: routes.homepage(),
        icon: LayoutList,
        permission: 'homepage.manage',
        description: 'Choose, order and show or hide the sections of the homepage.',
      },
      {
        label: 'Navigation',
        href: routes.navigation(),
        icon: Menu,
        permission: 'navigation.manage',
        description:
          'The links of the header, the sidebar, the footer sections and the social links.',
      },
      {
        label: 'Pages',
        href: routes.pages(),
        icon: FileText,
        permission: 'pages.manage',
        description: 'About us, the policies and other pages of your own text.',
      },
      {
        label: 'Blog posts',
        href: routes.blogPosts(),
        icon: Newspaper,
        permission: 'blog.manage',
        description: 'Write, schedule and publish the articles of the blog.',
      },
      {
        label: 'Blog categories',
        href: routes.blogCategories(),
        icon: FolderOpen,
        permission: 'blog.manage',
        description: 'Group the blog posts by subject; each category has its own page.',
      },
      {
        label: 'Blog tags',
        href: routes.blogTags(),
        icon: Hash,
        permission: 'blog.manage',
        description: 'Say what each post is about.',
      },
      {
        label: 'Blog authors',
        href: routes.blogAuthors(),
        icon: UserPen,
        permission: 'blog.manage',
        description: 'The bylines of the posts, with a bio and a photo.',
      },
      {
        label: 'FAQs',
        href: routes.faqs(),
        icon: MessageCircleQuestion,
        permission: 'faqs.manage',
        description:
          'Questions and answers for the FAQ page, the developer pages, games and categories.',
      },
    ],
  },
  {
    title: 'SEO',
    items: [
      {
        label: 'SEO settings',
        href: routes.seoSettings(),
        icon: SearchCheck,
        permission: 'seo.manage',
        description: 'Title templates, the default description and image, and verification codes.',
      },
      {
        label: 'Redirects',
        href: routes.redirects(),
        icon: Signpost,
        permission: 'redirects.manage',
        description: 'Send old addresses to new ones; see those made when an address changed.',
      },
      {
        label: 'Robots and sitemap',
        href: routes.robots(),
        icon: ListX,
        permission: 'seo.manage',
        description:
          'Paths search engines may not read, the indexing rules and the sitemap counts.',
      },
      {
        label: 'Missing metadata',
        href: routes.missingMetadata(),
        icon: FileSearch,
        permission: 'seo.manage',
        description: 'Public pages with no meta description or sharing image, or a title too long.',
      },
      {
        label: 'Broken links',
        href: routes.brokenLinks(),
        icon: Unlink,
        permission: 'seo.manage',
        description: 'Links in public content to pages that do not exist or are not public.',
      },
    ],
  },
  {
    title: 'Advertising',
    items: [
      {
        label: 'Ads overview',
        href: routes.ads(),
        icon: BadgeDollarSign,
        permission: 'ads.view',
        description:
          'Which providers are on, test mode, consent, and the switch that turns all ads off.',
      },
      {
        label: 'Ad providers',
        href: routes.adProviders(),
        icon: PlugZap,
        permission: 'ads.view',
        description:
          'AdSense, H5 Games Ads and our own promotions: their ids and whether they are on.',
      },
      {
        label: 'Placements',
        href: routes.adPlacements(),
        icon: LayoutTemplate,
        permission: 'ads.view',
        description:
          'Where ads may show on the website, on which devices, and what fills each place.',
      },
      {
        label: 'Ad units',
        href: routes.adUnits(),
        icon: RectangleHorizontal,
        permission: 'ads.view',
        description: 'The providers’ ad unit ids, each linked to the placement it fills.',
      },
      {
        label: 'Campaigns',
        href: routes.adCampaigns(),
        icon: Megaphone,
        permission: 'ads.view',
        description: 'Our own promotions and direct sponsorships: an image, a link and dates.',
      },
      {
        label: 'Ad rules',
        href: routes.adRules(),
        icon: SlidersHorizontal,
        permission: 'ads.manage',
        description: 'How often in-game ads may show, pre-game and mid-game ads, and test mode.',
      },
      {
        label: 'ads.txt',
        href: routes.adsTxt(),
        icon: FileCheck,
        permission: 'ads.manage',
        description: 'The list of sellers allowed to sell ads on the site, checked line by line.',
      },
      {
        label: 'Consent',
        href: routes.adConsent(),
        icon: UserCheck,
        permission: 'ads.manage',
        description:
          'Whether visitors are asked before personalised ads, and what happens without it.',
      },
      {
        label: 'Ad reports',
        href: routes.adReports(),
        icon: ChartColumn,
        permission: 'ads.view',
        description: 'The numbers the ad providers report, once they have approved the site.',
      },
    ],
  },
  {
    title: 'Insights',
    items: [
      {
        label: 'Analytics',
        href: routes.analytics(),
        icon: ChartLine,
        permission: 'analytics.view',
        description:
          'Visits, game launches and loads, sessions, top games, devices and traffic sources.',
      },
    ],
  },
  {
    title: 'Inbox',
    items: [
      {
        label: 'Contact messages',
        href: routes.contactInbox(),
        icon: Mail,
        permission: 'contact.manage',
        description: 'Messages sent with the contact form: triage, note and resolve them.',
        count: 'contactOpen',
      },
      {
        label: 'Game reports',
        href: routes.gameReportsInbox(),
        icon: Flag,
        permission: 'reports.manage',
        description: 'Problems players report about a game; hide a game in an emergency.',
        count: 'gameReportsOpen',
      },
    ],
  },
  {
    title: 'System',
    items: [
      {
        label: 'Admin users',
        href: routes.adminUsers(),
        icon: Users,
        permission: 'admin-users.manage',
        description: 'Invite admins, give them roles, sign them out or disable them.',
      },
      {
        label: 'Roles',
        href: routes.roles(),
        icon: ShieldCheck,
        permission: 'admin-users.manage',
        description: 'Choose what each role may see and change.',
      },
      {
        label: 'Settings',
        href: routes.settings(),
        icon: Settings,
        permission: 'settings.manage',
        description:
          'The site name, branding, maintenance mode, uploads, games, players, analytics and more.',
      },
      {
        label: 'Feature flags',
        href: routes.featureFlags(),
        icon: ToggleRight,
        permission: 'settings.manage',
        description: 'Turn ratings, favourites and game reports on or off on the website.',
      },
      {
        label: 'Jobs',
        href: routes.jobs(),
        icon: ListChecks,
        permission: 'games.view',
        description: 'Background work: the queues, failed jobs and failed game uploads.',
      },
      {
        label: 'Storage',
        href: routes.storage(),
        icon: HardDrive,
        permission: 'settings.manage',
        description: 'How much space files take, the biggest games and old versions to be cleaned.',
      },
      {
        label: 'Audit log',
        href: routes.auditLog(),
        icon: ScrollText,
        permission: 'audit-logs.view',
        description: 'Who did what and when, with the values before and after.',
      },
    ],
  },
];

/** The groups and items this admin may see: forbidden items go, and so does a group left empty. */
export function visibleNavigation(
  groups: readonly NavigationGroup[],
  granted: readonly PermissionKey[],
): NavigationGroup[] {
  return groups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => can(granted, item.permission)),
    }))
    .filter((group) => group.items.length > 0);
}

/** True when the item is the current page or a page under it (`/system/roles/new` is under Roles). */
export function isActiveItem(pathname: string, href: string): boolean {
  if (href === '/') {
    return pathname === '/';
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * The item the page belongs to, for the sidebar and the breadcrumbs: the one with the longest matching
 * address, so `/ads/providers` belongs to Ad providers and not to the Ads overview at `/ads`.
 */
export function activeItem(
  groups: readonly NavigationGroup[],
  pathname: string,
): NavigationItem | null {
  let found: NavigationItem | null = null;
  for (const group of groups) {
    for (const item of group.items) {
      if (isActiveItem(pathname, item.href) && item.href.length > (found?.href.length ?? -1)) {
        found = item;
      }
    }
  }
  return found;
}
