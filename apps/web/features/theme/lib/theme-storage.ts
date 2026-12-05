import { ThemeSchema, type PublicSettings } from '@zappyo/validation';

/*
 * The visitor's theme choice on this device (FE-0005 rules: `zappyo:` prefix and a version, every read
 * validated, storage errors never break the page).
 */

export type Theme = PublicSettings['defaultTheme'];

/** The localStorage key of the saved choice. The inline theme script reads the same key. */
export const THEME_STORAGE_KEY = 'zappyo:theme:v1';

/** The saved theme, or `null` when there is none, it is not a known theme, or storage is blocked. */
export function readStoredTheme(storage: Pick<Storage, 'getItem'>): Theme | null {
  try {
    const parsed = ThemeSchema.safeParse(storage.getItem(THEME_STORAGE_KEY));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Saves the choice. Returns false when storage is blocked (private mode, full quota). */
export function storeTheme(storage: Pick<Storage, 'setItem'>, theme: Theme): boolean {
  try {
    storage.setItem(THEME_STORAGE_KEY, theme);
    return true;
  } catch {
    return false;
  }
}

/** The other theme. */
export function oppositeTheme(theme: Theme): Theme {
  return theme === 'dark' ? 'light' : 'dark';
}
