/** Turns menu rows into the admin and public answers (packages/validation/src/navigation/navigation.schemas.ts). */
import {
  NavigationIconSchema,
  type AdminNavigationMenu,
  type NavigationIconName,
  type PublicNavigation,
  type PublicNavigationLink,
} from '@zappyo/validation';

import type { JsonObject } from '../../common/audit/index.js';
import type { LinkOf } from './navigation.links.js';
import type { NavigationItemRow, NavigationMenuRow } from './navigation.repository.js';

/** A stored icon that is no longer in the list shows none. */
function iconOf(icon: string | null): NavigationIconName | null {
  const parsed = NavigationIconSchema.safeParse(icon);
  return parsed.success ? parsed.data : null;
}

export function toAdminNavigationMenu(row: NavigationMenuRow, linkOf: LinkOf): AdminNavigationMenu {
  return {
    id: row.id,
    key: row.key,
    location: row.location,
    title: row.title,
    isVisible: row.isVisible,
    sortOrder: row.sortOrder,
    items: row.items.map((item) => ({
      id: item.id,
      label: item.label,
      linkType: item.linkType,
      target: item.target,
      icon: iconOf(item.icon),
      opensNewTab: item.opensNewTab,
      isVisible: item.isVisible,
      sortOrder: item.sortOrder,
      ...linkOf(item),
    })),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** The visible items of a menu that lead somewhere, as the website draws them. */
function publicLinksOf(row: NavigationMenuRow, linkOf: LinkOf): PublicNavigationLink[] {
  return row.items.flatMap((item) => {
    const { href } = linkOf(item);
    if (!item.isVisible || href === null) {
      return [];
    }
    return [{ label: item.label, href, icon: iconOf(item.icon), opensNewTab: item.opensNewTab }];
  });
}

/** Every visible menu by location, in order; a footer menu with no link to show is left out. */
export function toPublicNavigation(
  rows: readonly NavigationMenuRow[],
  linkOf: LinkOf,
): PublicNavigation {
  const visible = rows.filter((row) => row.isVisible);
  const linksAt = (location: NavigationMenuRow['location']): PublicNavigationLink[] =>
    visible.filter((row) => row.location === location).flatMap((row) => publicLinksOf(row, linkOf));
  return {
    header: linksAt('HEADER'),
    main: linksAt('SIDEBAR'),
    footer: visible
      .filter((row) => row.location === 'FOOTER')
      .map((row) => ({ title: row.title, links: publicLinksOf(row, linkOf) }))
      .filter((section) => section.links.length > 0),
    social: linksAt('SOCIAL'),
  };
}

export function menuAuditSnapshot(row: NavigationMenuRow): JsonObject {
  return {
    key: row.key,
    location: row.location,
    title: row.title,
    isVisible: row.isVisible,
    sortOrder: row.sortOrder,
  };
}

export function itemsAuditSnapshot(items: readonly NavigationItemRow[]): JsonObject[] {
  return items.map((item) => ({
    label: item.label,
    linkType: item.linkType,
    target: item.target,
    icon: item.icon,
    opensNewTab: item.opensNewTab,
    isVisible: item.isVisible,
  }));
}
