'use client';

import { useSyncExternalStore } from 'react';

/** Below 768px a table turns into stacked cards (kyp/adminpanel/ui-ux.md section 14). */
const NARROW_QUERY = '(width < 48rem)';

function subscribe(onChange: () => void): () => void {
  if (typeof window.matchMedia !== 'function') {
    return () => undefined;
  }
  const query = window.matchMedia(NARROW_QUERY);
  query.addEventListener('change', onChange);
  return () => {
    query.removeEventListener('change', onChange);
  };
}

function isNarrow(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia(NARROW_QUERY).matches;
}

/** The server draws the desktop table; the browser switches to cards on a phone. */
function serverSnapshot(): boolean {
  return false;
}

/** True below 768px. One layout is drawn at a time, so links and checkboxes are never doubled. */
export function useNarrowScreen(): boolean {
  return useSyncExternalStore(subscribe, isNarrow, serverSnapshot);
}
