'use client';

import { useEffect, useMemo, useRef } from 'react';

export const UNSAVED_CHANGES_MESSAGE = 'You have unsaved changes. Leave this page and lose them?';

export type UnsavedGuard = {
  /** For a navigation the code starts itself (Cancel): `true` when there is nothing to lose or the admin agrees. */
  confirmLeave: () => boolean;
  /** Lets the next page load through without asking (after a save, or "reload the latest version"). */
  release: () => void;
};

/** A click that would open another page of this site in this tab, or `null`. */
function internalLinkOf(event: MouseEvent): HTMLAnchorElement | null {
  if (event.defaultPrevented || event.button !== 0) {
    return null;
  }
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
    return null;
  }
  const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
  if (!(link instanceof HTMLAnchorElement)) {
    return null;
  }
  if ((link.target !== '' && link.target !== '_self') || link.hasAttribute('download')) {
    return null;
  }
  const url = new URL(link.href);
  if (url.origin !== window.location.origin) {
    // Another site unloads this page: beforeunload asks.
    return null;
  }
  const samePage =
    url.pathname === window.location.pathname && url.search === window.location.search;
  return samePage ? null : link;
}

/**
 * Asks before unsaved changes are lost (kyp/adminpanel/conventions.md section 3): on closing or reloading
 * the tab (the browser's own question) and on following a link inside the panel (a confirm). The Back
 * button of the browser cannot be stopped in the App Router; the browser's own cache keeps nothing either,
 * so the guard covers links, Cancel, sign-out and closing the tab. `message` is the question of the confirm
 * (an upload in progress asks its own); the browser words its own question on closing the tab.
 */
export function useUnsavedGuard(
  isDirty: boolean,
  message: string = UNSAVED_CHANGES_MESSAGE,
): UnsavedGuard {
  const dirty = useRef(isDirty);
  const question = useRef(message);

  useEffect(() => {
    question.current = message;
  }, [message]);

  useEffect(() => {
    dirty.current = isDirty;
    if (!isDirty) {
      return undefined;
    }
    function onBeforeUnload(event: BeforeUnloadEvent): void {
      if (dirty.current) {
        event.preventDefault();
      }
    }
    function onClick(event: MouseEvent): void {
      if (!dirty.current || internalLinkOf(event) === null) {
        return;
      }
      if (window.confirm(question.current)) {
        dirty.current = false;
        return;
      }
      // Captured before React and Next.js see the click, so the link does nothing.
      event.preventDefault();
      event.stopPropagation();
    }
    window.addEventListener('beforeunload', onBeforeUnload);
    document.addEventListener('click', onClick, true);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      document.removeEventListener('click', onClick, true);
    };
  }, [isDirty]);

  return useMemo(
    () => ({
      confirmLeave: () => {
        if (!dirty.current || window.confirm(question.current)) {
          dirty.current = false;
          return true;
        }
        return false;
      },
      release: () => {
        dirty.current = false;
      },
    }),
    [],
  );
}
