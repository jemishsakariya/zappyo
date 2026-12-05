import type { JSX } from 'react';

import { SIDEBAR_ATTRIBUTE, SIDEBAR_STORAGE_KEY } from '../lib/sidebar-storage';

/**
 * Applies the saved sidebar choice before the first paint, so the sidebar never opens and then snaps to
 * the rail. Without a choice nothing is set and CSS picks by screen width. Kept tiny and free of imports.
 */
const SCRIPT = `(function(){try{var s=localStorage.getItem(${JSON.stringify(SIDEBAR_STORAGE_KEY)});if(s==='open'||s==='rail'){document.documentElement.dataset.${SIDEBAR_ATTRIBUTE}=s}}catch(e){}})();`;

type SidebarScriptProps = {
  /** The per-request CSP nonce. */
  nonce?: string | undefined;
};

/** The inline script for `<head>`. */
export function SidebarScript({ nonce }: SidebarScriptProps): JSX.Element {
  return <script nonce={nonce} dangerouslySetInnerHTML={{ __html: SCRIPT }} />;
}
