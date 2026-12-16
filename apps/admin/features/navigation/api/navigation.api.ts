import {
  AdminNavigationMenuSchema,
  NavigationLinkTargetsSchema,
  type AdminNavigationMenu,
  type CreateNavigationMenuBodySchema,
  type NavigationLinkTargets,
  type ReplaceNavigationItemsBody,
  type UpdateNavigationMenuBody,
} from '@zappyo/validation';
import { z } from 'zod';

import { apiClient } from '@/services/api-client';

/*
 * Plain calls to the navigation routes (kyp/backend/api-design.md, navigation; P4-BE-11, P4-AD-16). Every
 * route needs `navigation.manage`. A menu's items are saved whole, in order, with the menu's `updatedAt`.
 */

const menuPath = (menuId: string): string => `/navigation/menus/${encodeURIComponent(menuId)}`;

export type NewNavigationMenuBody = z.input<typeof CreateNavigationMenuBodySchema>;

/** `GET /navigation/menus`: every menu with its items, by location and in order. */
export function listMenus(signal?: AbortSignal): Promise<AdminNavigationMenu[]> {
  return apiClient.get('/navigation/menus', z.array(AdminNavigationMenuSchema), {
    ...(signal === undefined ? {} : { signal }),
  });
}

/** `GET /navigation/link-targets`: the categories, pages and collections an item may point at. */
export function listLinkTargets(signal?: AbortSignal): Promise<NavigationLinkTargets> {
  return apiClient.get('/navigation/link-targets', NavigationLinkTargetsSchema, {
    ...(signal === undefined ? {} : { signal }),
  });
}

/** `POST /navigation/menus`: a menu (a footer section) after the others of its location. */
export function createMenu(body: NewNavigationMenuBody): Promise<AdminNavigationMenu> {
  return apiClient.send('POST', '/navigation/menus', AdminNavigationMenuSchema, { body });
}

/** `PATCH /navigation/menus/:id`: title, visibility or place, with the `updatedAt` loaded. */
export function updateMenu(
  menuId: string,
  body: UpdateNavigationMenuBody,
): Promise<AdminNavigationMenu> {
  return apiClient.send('PATCH', menuPath(menuId), AdminNavigationMenuSchema, { body });
}

/** `DELETE /navigation/menus/:id`: the menu goes with its items. */
export function deleteMenu(menuId: string): Promise<void> {
  return apiClient.sendWithoutData('DELETE', menuPath(menuId));
}

/** `PUT /navigation/menus/:id/items`: the whole ordered list of items. */
export function replaceItems(
  menuId: string,
  body: ReplaceNavigationItemsBody,
): Promise<AdminNavigationMenu> {
  return apiClient.send('PUT', `${menuPath(menuId)}/items`, AdminNavigationMenuSchema, { body });
}
