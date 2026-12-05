import type { JSX } from 'react';

import { THEME_STORAGE_KEY } from '../lib/theme-storage';

/**
 * Picks the theme before the first paint: the saved choice, otherwise the system setting
 * (kyp/adminpanel/ui-ux.md section 15). The server renders `data-theme="dark"`; this only changes it.
 * Kept tiny and free of imports: it runs before any bundle loads.
 */
const SCRIPT = `(function(){var d=document.documentElement;try{var t=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)});if(t==='light'||t==='dark'){d.dataset.theme=t;return}}catch(e){}if(window.matchMedia&&window.matchMedia('(prefers-color-scheme: light)').matches){d.dataset.theme='light'}})();`;

type ThemeScriptProps = {
  /** The per-request CSP nonce. */
  nonce?: string | undefined;
};

/** The inline script for `<head>`. */
export function ThemeScript({ nonce }: ThemeScriptProps): JSX.Element {
  return <script nonce={nonce} dangerouslySetInnerHTML={{ __html: SCRIPT }} />;
}
