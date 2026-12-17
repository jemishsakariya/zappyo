'use client';

import { useEffect, useRef, type RefObject } from 'react';

/**
 * Keeps keyboard focus in `group` when its buttons change (P8-AD-03). An action can remove its own button
 * (Publish becomes Unpublish), and focus is then on the page itself: the next Tab starts again at the top
 * of the page, or in Firefox and WebKit leaves it. When `buttons` (a key naming the buttons offered) changes
 * and nothing has focus, the first enabled button of the group takes it. Nothing moves on the first render
 * or while something else has focus.
 */
export function useFocusKeptIn(group: RefObject<HTMLElement | null>, buttons: string): void {
  const shown = useRef(buttons);
  useEffect(() => {
    if (shown.current === buttons) {
      return;
    }
    shown.current = buttons;
    const focused = document.activeElement;
    if (focused !== null && focused !== document.body) {
      return;
    }
    group.current?.querySelector<HTMLElement>('button:not(:disabled)')?.focus();
  }, [group, buttons]);
}
