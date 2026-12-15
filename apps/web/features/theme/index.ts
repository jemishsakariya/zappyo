/** Theme: the inline script that applies the saved choice before paint, and the toggle. */
export { ThemeScript } from './components/theme-script';
export { ThemeToggle } from './components/theme-toggle';
export { applyTheme } from './lib/apply-theme';
export { loadDefaultTheme } from './lib/load-default-theme';
export { readStoredTheme, storeTheme, THEME_STORAGE_KEY, type Theme } from './lib/theme-storage';
