'use client';

import { useEffect, useSyncExternalStore } from 'react';

import { loadPage } from '@/lib/browser-navigation';

/**
 * The path the browser loaded this document at: the navigation entry's address. `null` when the browser
 * does not say (then the page counts as loaded in full).
 */
function documentPath(): string | null {
  const [entry] = performance.getEntriesByType('navigation');
  return entry === undefined ? null : new URL(entry.name).pathname;
}

/** True when the browser loaded this document at the address it shows now. */
function isLoadedHere(): boolean {
  const path = documentPath();
  return path === null || path === window.location.pathname;
}

/** The answer never changes while the page lives: nothing to subscribe to. */
function subscribe(): () => void {
  return () => undefined;
}

/**
 * True once this page is known to be the document the browser loaded, not a page reached by a client-side
 * route change (on the server, `false`). The Content Security Policy belongs to the document, so a page
 * with a policy of its own (the build preview may frame the game hosts) loads itself again in full when it
 * was reached the other way.
 */
export function useFullPageLoad(): boolean {
  const isFullLoad = useSyncExternalStore(subscribe, isLoadedHere, () => false);
  useEffect(() => {
    if (!isLoadedHere()) {
      loadPage(window.location.href);
    }
  }, []);
  return isFullLoad;
}
