import { readStoredTheme, storeTheme, type Theme } from './theme-storage';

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

/**
 * Applies the saved choice where the inline theme script could not run: on a page Next.js draws in the
 * browser (a 404 or an error page), React adds that script to the page, and browsers never run a script
 * added that way (found by P8-FE-04). Does nothing when the page already shows the saved theme or there is
 * no saved choice.
 */
export function restoreStoredTheme(): void {
  const stored = readStoredTheme(window.localStorage);
  if (stored !== null && document.documentElement.dataset.theme !== stored) {
    document.documentElement.dataset.theme = stored;
    document.dispatchEvent(new Event(THEME_CHANGE_EVENT));
  }
}
