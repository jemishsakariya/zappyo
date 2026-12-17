'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';

/** Whether this document was loaded at another path and reached this one inside the app. */
function reachedInsideTheApp(): boolean {
  const [entry] = performance.getEntriesByType('navigation');
  return entry !== undefined && new URL(entry.name).pathname !== window.location.pathname;
}

/**
 * Keeps keyboard focus on the page when the screen changes (kyp/adminpanel/ui-ux.md section 13). A link
 * inside the old screen (a checklist line, a table row, the sign-in form) is removed with it, and the
 * browser then leaves focus nowhere: the next Tab would start after an element that no longer exists. In
 * that case focus goes to `<main>` (`targetId`), so the next Tab starts at the new screen's content. Focus
 * that is still on something, such as a sidebar or tab link, stays where it is; a page loaded in full keeps
 * the browser's own start, where the first Tab reaches the skip link.
 */
export function FocusAfterNavigation({ targetId }: { targetId: string }): null {
  const pathname = usePathname();
  const isFirstScreen = useRef(true);
  useEffect(() => {
    const first = isFirstScreen.current;
    isFirstScreen.current = false;
    if (first && !reachedInsideTheApp()) {
      return;
    }
    const active = document.activeElement;
    if (active === null || active === document.body) {
      document.getElementById(targetId)?.focus({ preventScroll: true });
    }
  }, [pathname, targetId]);
  return null;
}
