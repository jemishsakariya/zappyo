import { z } from 'zod';

import {
  dataOf,
  PublicNavigationLinkSchema,
  PublicNavigationSchema,
  PublicNavigationSectionSchema,
} from '@zappyo/validation';

import { CACHE_LIFETIME_SECONDS, cacheTags } from '@/lib/cache-tags';

import { apiRequest } from './api-client';

/**
 * A menu link as the website reads it: the API's link, except that `icon` is any text. The API may learn a
 * new icon before this website is deployed; that link then shows no icon instead of the whole answer
 * failing its schema and every menu disappearing.
 */
const MenuLinkSchema = PublicNavigationLinkSchema.extend({ icon: z.string().nullable() });

const MenuSchema = PublicNavigationSchema.extend({
  header: z.array(MenuLinkSchema),
  main: z.array(MenuLinkSchema),
  footer: z.array(PublicNavigationSectionSchema.extend({ links: z.array(MenuLinkSchema) })),
  social: z.array(MenuLinkSchema),
});

const NavigationResponseSchema = dataOf(MenuSchema);

/** One link of `GET /v1/navigation`, its icon not yet checked against the icons the website draws. */
export type MenuLink = z.infer<typeof MenuLinkSchema>;
/** `GET /v1/navigation`: the header, sidebar, footer and social menus, in order. */
export type Menus = z.infer<typeof MenuSchema>;

/**
 * Every visible menu (`GET /v1/navigation`), cached under the `navigation` tag, which the API refreshes
 * when a menu changes or a category, page or collection a menu links to does.
 */
export async function getNavigation(): Promise<Menus> {
  const response = await apiRequest('/v1/navigation', {
    schema: NavigationResponseSchema,
    cache: { tags: [cacheTags.navigation()], revalidateSeconds: CACHE_LIFETIME_SECONDS.list },
  });
  return response.data;
}
