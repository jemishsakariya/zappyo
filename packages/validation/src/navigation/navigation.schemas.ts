/**
 * Contracts of the navigation routes (kyp/backend/api-design.md, navigation; P4-BE-11). A menu has a
 * location (`HEADER`, `SIDEBAR`, `FOOTER`, `SOCIAL`) and ordered items. An item points at a site path, an
 * https address, or a category, CMS page or collection by id, so a renamed item's link follows its new slug.
 *
 * `GET /v1/navigation` answers every visible menu in the shape the website draws (`SiteNavigation` in
 * `apps/web/features/navigation/lib/navigation.ts`): header links, the sidebar's main links with their
 * icons, the footer sections and the social links.
 */
import { z } from 'zod';

import { HttpsUrlSchema } from '../common/formats.js';
import { IdSchema } from '../common/ids.js';
import { LoadedUpdatedAtSchema, atLeastOneChange } from '../common/updates.js';
import {
  NavigationLinkTypeSchema,
  NavigationLocationSchema,
  type NavigationLinkType,
} from '../content/content-enums.js';

/**
 * The icons a sidebar item may show: a copy of the keys of `NAV_ICONS` in `@zappyo/ui` (this package may
 * not import the UI kit). A website test keeps the two lists equal.
 */
export const NAVIGATION_ICON_NAMES = [
  'home',
  'recently-played',
  'new-games',
  'popular',
  'trending',
  'favorites',
  'games',
  'collections',
  'blog',
] as const;
export const NavigationIconSchema = z.enum(NAVIGATION_ICON_NAMES);

/** The most items one menu holds. */
export const NAVIGATION_MENU_MAX_ITEMS = 50;

const MenuKeySchema = z
  .string()
  .trim()
  .min(1, 'Enter a key.')
  .max(60, 'Use at most 60 characters.')
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Use lower-case letters, digits and single hyphens.');
const MenuTitleSchema = z
  .string()
  .trim()
  .min(1, 'Enter a title.')
  .max(80, 'Use at most 80 characters.');

/** A path on this site, as typed: starts with one `/`; a query or fragment may follow. */
export const SitePathSchema = z
  .string()
  .trim()
  .min(1, 'Enter a path.')
  .max(500, 'Use at most 500 characters.')
  .refine((path) => path.startsWith('/') && !path.startsWith('//'), {
    message: 'Enter a path on this site that starts with /, not a full address.',
  })
  .refine((path) => !/[\s\\]/.test(path), { message: 'A path cannot hold spaces or backslashes.' });

/** Whether an item's target fits its link type. */
function targetFits(linkType: NavigationLinkType, target: string): boolean {
  switch (linkType) {
    case 'INTERNAL_PATH':
      return SitePathSchema.safeParse(target).success;
    case 'EXTERNAL':
      return HttpsUrlSchema.safeParse(target).success;
    default:
      return IdSchema.safeParse(target).success;
  }
}

export const NavigationItemInputSchema = z
  .strictObject({
    label: z.string().trim().min(1, 'Enter a label.').max(60, 'Use at most 60 characters.'),
    linkType: NavigationLinkTypeSchema,
    /** A path, an https address, or the id of the category, page or collection. */
    target: z.string().trim().min(1).max(2_000),
    icon: NavigationIconSchema.nullable().default(null),
    opensNewTab: z.boolean().default(false),
    isVisible: z.boolean().default(true),
  })
  .refine((item) => targetFits(item.linkType, item.target), {
    message:
      'The link does not fit its type: a site path starts with /, an outside address with https://, and a category, page or collection is chosen from the list.',
    path: ['target'],
  });

export const AdminNavigationItemSchema = z.object({
  id: IdSchema,
  label: z.string(),
  linkType: NavigationLinkTypeSchema,
  target: z.string(),
  icon: NavigationIconSchema.nullable(),
  opensNewTab: z.boolean(),
  isVisible: z.boolean(),
  sortOrder: z.number().int(),
  /**
   * Where the link leads now: the path or address, or `null` when its category, page or collection is not
   * public (the website leaves the item out).
   */
  href: z.string().nullable(),
  /** The name of the category, page or collection it points at; `null` for a path or address, or when gone. */
  targetName: z.string().nullable(),
});

export const AdminNavigationMenuSchema = z.object({
  id: IdSchema,
  key: z.string(),
  location: NavigationLocationSchema,
  title: z.string(),
  isVisible: z.boolean(),
  sortOrder: z.number().int(),
  items: z.array(AdminNavigationItemSchema),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

/** `POST /v1/admin/navigation/menus`: the menu goes after the other menus of its location. */
export const CreateNavigationMenuBodySchema = z.strictObject({
  key: MenuKeySchema,
  location: NavigationLocationSchema,
  title: MenuTitleSchema,
  isVisible: z.boolean().default(true),
});

/** `PATCH /v1/admin/navigation/menus/{menuId}`: the key and location never change. */
export const UpdateNavigationMenuBodySchema = z
  .strictObject({
    title: MenuTitleSchema.optional(),
    isVisible: z.boolean().optional(),
    /** The menu's place among the menus of its location (smaller first). */
    sortOrder: z.number().int().min(0).max(10_000).optional(),
    updatedAt: LoadedUpdatedAtSchema,
  })
  .refine(atLeastOneChange, { message: 'Change at least one field.' });

/** `PUT /v1/admin/navigation/menus/{menuId}/items`: the whole list, in order. */
export const ReplaceNavigationItemsBodySchema = z.strictObject({
  items: z
    .array(NavigationItemInputSchema)
    .max(NAVIGATION_MENU_MAX_ITEMS, `A menu holds at most ${NAVIGATION_MENU_MAX_ITEMS} items.`),
  updatedAt: LoadedUpdatedAtSchema,
});

export const NavigationMenuParamsSchema = z.object({ menuId: IdSchema });

/**
 * A category, CMS page or collection a menu item may point at, for the admin panel's link picker
 * (`GET /v1/admin/navigation/link-targets`, P4-AD-16): its id (the item's `target`), its name, and where it
 * leads now (`null` while the public cannot see it, as on a menu item).
 */
export const NavigationLinkTargetSchema = z.object({
  id: IdSchema,
  name: z.string(),
  href: z.string().nullable(),
});

/** The most targets of each kind the picker's route answers, by name. */
export const NAVIGATION_LINK_TARGETS_MAX = 1_000;

export const NavigationLinkTargetsSchema = z.object({
  categories: z.array(NavigationLinkTargetSchema),
  pages: z.array(NavigationLinkTargetSchema),
  collections: z.array(NavigationLinkTargetSchema),
});

/** One link as the website draws it. */
export const PublicNavigationLinkSchema = z.object({
  label: z.string(),
  /** A site path or an https address. */
  href: z.string(),
  icon: NavigationIconSchema.nullable(),
  opensNewTab: z.boolean(),
});

export const PublicNavigationSectionSchema = z.object({
  title: z.string(),
  links: z.array(PublicNavigationLinkSchema),
});

/** `GET /v1/navigation`: every visible menu, in order; hidden items and links to hidden items left out. */
export const PublicNavigationSchema = z.object({
  /** The header menus' links, one after another. */
  header: z.array(PublicNavigationLinkSchema),
  /** The sidebar menus' links (the sidebar's main links). */
  main: z.array(PublicNavigationLinkSchema),
  /** One section per footer menu that has a link to show. */
  footer: z.array(PublicNavigationSectionSchema),
  social: z.array(PublicNavigationLinkSchema),
});

export type NavigationIconName = z.infer<typeof NavigationIconSchema>;
export type NavigationItemInput = z.infer<typeof NavigationItemInputSchema>;
export type AdminNavigationItem = z.infer<typeof AdminNavigationItemSchema>;
export type AdminNavigationMenu = z.infer<typeof AdminNavigationMenuSchema>;
export type CreateNavigationMenuBody = z.infer<typeof CreateNavigationMenuBodySchema>;
export type UpdateNavigationMenuBody = z.infer<typeof UpdateNavigationMenuBodySchema>;
export type ReplaceNavigationItemsBody = z.infer<typeof ReplaceNavigationItemsBodySchema>;
export type NavigationLinkTarget = z.infer<typeof NavigationLinkTargetSchema>;
export type NavigationLinkTargets = z.infer<typeof NavigationLinkTargetsSchema>;
export type PublicNavigationLink = z.infer<typeof PublicNavigationLinkSchema>;
export type PublicNavigation = z.infer<typeof PublicNavigationSchema>;
