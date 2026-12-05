/*
 * The visitor's sidebar choice on this device: open (232px) or the icon rail (64px). Same rules as the
 * theme: `zappyo:` prefix and a version, reads checked, storage errors never break the page.
 */

export type SidebarState = 'open' | 'rail';

/** The localStorage key. The inline sidebar script reads the same key. */
export const SIDEBAR_STORAGE_KEY = 'zappyo:sidebar:v1';

/** The `data-sidebar` attribute on `<html>` carries the saved choice; without it the screen width decides. */
export const SIDEBAR_ATTRIBUTE = 'sidebar';

export function isSidebarState(value: unknown): value is SidebarState {
  return value === 'open' || value === 'rail';
}

/** The saved choice, or `null` when there is none, it is unknown, or storage is blocked. */
export function readStoredSidebar(storage: Pick<Storage, 'getItem'>): SidebarState | null {
  try {
    const value = storage.getItem(SIDEBAR_STORAGE_KEY);
    return isSidebarState(value) ? value : null;
  } catch {
    return null;
  }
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
