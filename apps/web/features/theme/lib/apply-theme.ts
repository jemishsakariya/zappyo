import { storeTheme, type Theme } from './theme-storage';

/** Fired on the document when the theme changes in this tab. */
export const THEME_CHANGE_EVENT = 'zappyo:theme-change';

/**
 * Switches the page to a theme at once and remembers the choice on this device. Used by the header toggle
 * and by the account pages, which apply the player's saved preference (P3-FE-15).
 */
export function applyTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
  storeTheme(window.localStorage, theme);
  document.dispatchEvent(new Event(THEME_CHANGE_EVENT));
}
