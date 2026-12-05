import type { JSX } from 'react';

import { THEME_STORAGE_KEY } from '../lib/theme-storage';

/**
 * Applies the saved theme before the first paint, so a visitor who chose light never sees a dark flash.
 * The server already rendered `<html data-theme>` with the site default; this only overrides it with a
 * valid saved choice. Kept tiny and free of imports: it runs before any bundle loads.
 */
const SCRIPT = `(function(){try{var t=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)});if(t==='light'||t==='dark'){document.documentElement.dataset.theme=t}}catch(e){}})();`;

type ThemeScriptProps = {
  /** The per-request CSP nonce (P1-FE-10). */
  nonce?: string | undefined;
};

/** The inline script for `<head>`. */
export function ThemeScript({ nonce }: ThemeScriptProps): JSX.Element {
  return <script nonce={nonce} dangerouslySetInnerHTML={{ __html: SCRIPT }} />;
}
