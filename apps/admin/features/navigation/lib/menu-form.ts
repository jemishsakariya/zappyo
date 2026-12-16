import type { AdminNavigationMenu, NavigationLocation } from '@zappyo/validation';
import { z } from 'zod';

import { createSlug } from '@zappyo/utilities';

/*
 * The form of a menu (a footer section) (P4-AD-16): its title, whether the website shows it, and, once
 * saved, its place among the menus of the same place. The API's key is made from the place and the title.
 */

const ORDER_MESSAGE = 'Enter a whole number from 0 to 10,000.';

export const MenuFormSchema = z.object({
  title: z.string().trim().min(1, 'Enter a title.').max(80, 'Use at most 80 characters.'),
  isVisible: z.boolean(),
  sortOrder: z
    .number(ORDER_MESSAGE)
    .int(ORDER_MESSAGE)
    .min(0, ORDER_MESSAGE)
    .max(10_000, ORDER_MESSAGE),
});

export type MenuFormValues = z.input<typeof MenuFormSchema>;
export type MenuFormOutput = z.output<typeof MenuFormSchema>;

export function menuValuesOf(menu: AdminNavigationMenu | null): MenuFormValues {
  return menu === null
    ? { title: '', isVisible: true, sortOrder: 0 }
    : { title: menu.title, isVisible: menu.isVisible, sortOrder: menu.sortOrder };
}

/** The menu's key: "footer-help-and-support". The API refuses one in use (`409 ALREADY_EXISTS`). */
export function menuKeyOf(location: NavigationLocation, title: string): string {
  return createSlug(`${location.toLowerCase()} ${title}`, 60);
}
