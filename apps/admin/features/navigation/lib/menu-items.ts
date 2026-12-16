import {
  HttpsUrlSchema,
  NAVIGATION_ICON_NAMES,
  SitePathSchema,
  publicPaths,
  type AdminNavigationItem,
  type NavigationIconName,
  type NavigationItemInput,
  type NavigationLinkTarget,
  type NavigationLinkType,
  type NavigationLocation,
} from '@zappyo/validation';
import { z } from 'zod';

/*
 * Words and rules of the navigation screen (P4-AD-16; kyp/adminpanel/screens.md, navigation). A menu has a
 * place (header, sidebar, footer, social links) and ordered items. An item links to a page of the site
 * (`publicPaths`, decision 0025 point 4), a category, a CMS page, a collection, or an https address.
 */

export const LOCATION_TABS: ReadonlyArray<{
  location: NavigationLocation;
  label: string;
  description: string;
}> = [
  {
    location: 'HEADER',
    label: 'Header',
    description: 'The links across the top of every page.',
  },
  {
    location: 'SIDEBAR',
    label: 'Sidebar',
    description: 'The main links in the side menu, each with an icon.',
  },
  {
    location: 'FOOTER',
    label: 'Footer',
    description: 'The sections at the bottom of every page, each a title with its links.',
  },
  {
    location: 'SOCIAL',
    label: 'Social links',
    description: 'Links to the site’s social media pages, shown in the footer.',
  },
];

/** What one menu of the place is called: "section" in the footer, "menu" elsewhere. */
export function menuWordOf(location: NavigationLocation): string {
  return location === 'FOOTER' ? 'section' : 'menu';
}

/** The fixed pages of the website an item may link to, from `publicPaths`. */
export const SITE_PAGES: ReadonlyArray<{ path: string; label: string }> = [
  { path: publicPaths.home(), label: 'Home' },
  { path: publicPaths.games(), label: 'All games' },
  { path: publicPaths.newGames(), label: 'New games' },
  { path: publicPaths.popularGames(), label: 'Popular games' },
  { path: publicPaths.trendingGames(), label: 'Trending games' },
  { path: publicPaths.blog(), label: 'Blog' },
  { path: publicPaths.faq(), label: 'FAQ' },
  { path: publicPaths.search(), label: 'Search' },
];

const ICON_LABELS: Record<NavigationIconName, string> = {
  home: 'Home',
  'recently-played': 'Recently played',
  'new-games': 'New games',
  popular: 'Popular',
  trending: 'Trending',
  favorites: 'Favourites',
  games: 'Games',
  collections: 'Collections',
  blog: 'Blog',
};

export const ICON_OPTIONS = NAVIGATION_ICON_NAMES.map((icon) => ({
  value: icon,
  label: ICON_LABELS[icon],
}));

export const LINK_KIND_LABELS: Record<NavigationLinkType, string> = {
  INTERNAL_PATH: 'A page of the site',
  CATEGORY: 'A category',
  PAGE: 'A CMS page',
  COLLECTION: 'A collection',
  EXTERNAL: 'An outside address',
};

/** The item types whose target is chosen from a list of the site's things. */
export function isOwnedTarget(linkType: NavigationLinkType): boolean {
  return linkType === 'CATEGORY' || linkType === 'PAGE' || linkType === 'COLLECTION';
}

/** Where an item leads, in a few words: "/games", "Category · Action", "https://…". */
export function itemDestination(item: AdminNavigationItem): string {
  if (item.linkType === 'INTERNAL_PATH' || item.linkType === 'EXTERNAL') {
    return item.target;
  }
  const kind = { CATEGORY: 'Category', PAGE: 'Page', COLLECTION: 'Collection' }[item.linkType];
  return `${kind} · ${item.targetName ?? 'deleted'}`;
}

/** True when the item points at a category, page or collection the public cannot see. */
export function isTargetHidden(item: AdminNavigationItem): boolean {
  return isOwnedTarget(item.linkType) && item.href === null;
}

/** The item as the `PUT …/items` body takes it back. */
export function itemInputOf(item: AdminNavigationItem): NavigationItemInput {
  return {
    label: item.label,
    linkType: item.linkType,
    target: item.target,
    icon: item.icon,
    opensNewTab: item.opensNewTab,
    isVisible: item.isVisible,
  };
}

/** The item dialog's form. The target is checked against its type here, with words for each. */
export const ItemFormSchema = z
  .object({
    label: z.string().trim().min(1, 'Enter a label.').max(60, 'Use at most 60 characters.'),
    linkType: z.enum(['INTERNAL_PATH', 'CATEGORY', 'PAGE', 'COLLECTION', 'EXTERNAL']),
    target: z.string().nullable(),
    icon: z.enum(NAVIGATION_ICON_NAMES).nullable(),
    opensNewTab: z.boolean(),
    isVisible: z.boolean(),
  })
  .superRefine((values, context) => {
    const target = values.target?.trim() ?? '';
    if (values.linkType === 'EXTERNAL' && !HttpsUrlSchema.safeParse(target).success) {
      context.addIssue({
        code: 'custom',
        path: ['target'],
        message: 'Enter a full address that starts with https://.',
      });
    }
    if (values.linkType === 'INTERNAL_PATH' && !SitePathSchema.safeParse(target).success) {
      context.addIssue({ code: 'custom', path: ['target'], message: 'Choose a page of the site.' });
    }
    if (isOwnedTarget(values.linkType) && target === '') {
      context.addIssue({
        code: 'custom',
        path: ['target'],
        message: `Choose ${LINK_KIND_LABELS[values.linkType].replace(/^A /, 'a ')}.`,
      });
    }
  });

export type ItemFormValues = z.input<typeof ItemFormSchema>;
export type ItemFormOutput = z.output<typeof ItemFormSchema>;

/** The form's values: the item as saved, or a new item that fits the place. */
export function itemValuesOf(
  item: AdminNavigationItem | null,
  location: NavigationLocation,
): ItemFormValues {
  if (item !== null) {
    return {
      label: item.label,
      linkType: item.linkType,
      target: item.target,
      icon: item.icon,
      opensNewTab: item.opensNewTab,
      isVisible: item.isVisible,
    };
  }
  const isSocial = location === 'SOCIAL';
  return {
    label: '',
    linkType: isSocial ? 'EXTERNAL' : 'INTERNAL_PATH',
    target: null,
    icon: null,
    opensNewTab: isSocial,
    isVisible: true,
  };
}

/** The saved item from the form: a sidebar icon only in the sidebar. */
export function itemInputFrom(
  values: ItemFormOutput,
  location: NavigationLocation,
): NavigationItemInput {
  return {
    label: values.label,
    linkType: values.linkType,
    target: values.target?.trim() ?? '',
    icon: location === 'SIDEBAR' ? values.icon : null,
    opensNewTab: values.opensNewTab,
    isVisible: values.isVisible,
  };
}

/** A choice of the target select: "Action", or "Summer sale (not public)". */
export function targetOptions(
  targets: readonly NavigationLinkTarget[],
): Array<{ value: string; label: string }> {
  return targets.map((target) => ({
    value: target.id,
    label: target.href === null ? `${target.name} (not public)` : target.name,
  }));
}
