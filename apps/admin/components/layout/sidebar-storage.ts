/*
 * The admin's sidebar choice in this browser: open (248px) or icons only (64px)
 * (kyp/adminpanel/ui-ux.md section 2). Same rules as the theme: `zappyo:admin-` prefix and a version,
 * reads checked, storage errors never break the page.
 */

export type SidebarState = 'open' | 'rail';

/** The localStorage key. The inline sidebar script reads the same key. */
export const SIDEBAR_STORAGE_KEY = 'zappyo:admin-sidebar:v1';

/** `<html data-sidebar>` carries the saved choice; without it the screen width decides. */
export const SIDEBAR_ATTRIBUTE = 'sidebar';

export function isSidebarState(value: unknown): value is SidebarState {
  return value === 'open' || value === 'rail';
}

/** Saves the choice. Returns false when storage is blocked. */
export function storeSidebar(storage: Pick<Storage, 'setItem'>, state: SidebarState): boolean {
  try {
    storage.setItem(SIDEBAR_STORAGE_KEY, state);
    return true;
  } catch {
    return false;
  }
}
