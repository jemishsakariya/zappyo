/*
 * Where the website draws a host-drawn ad break (P5-FE-08): the overlay's box. The player shows the overlay
 * when a break starts, a moment before the provider is asked, so the provider waits for the box here; a
 * box that never comes is not an error, the break runs without one.
 */

/** How long a break waits for the overlay's box before it runs without one. */
export const AD_BREAK_CONTAINER_WAIT_MS = 2000;

export type AdBreakContainer = {
  /** The overlay box's `ref`: the element when it is drawn, `null` when it goes. */
  readonly bind: (element: HTMLElement | null) => void;
  /** The box now, or the next one drawn within `timeoutMs`; `null` when none comes. */
  readonly next: (timeoutMs: number) => Promise<HTMLElement | null>;
};

export function createAdBreakContainer(): AdBreakContainer {
  let current: HTMLElement | null = null;
  let waiters: ((element: HTMLElement) => void)[] = [];

  return {
    bind: (element) => {
      current = element;
      if (element === null) {
        return;
      }
      const waiting = waiters;
      waiters = [];
      for (const waiter of waiting) {
        waiter(element);
      }
    },
    next: (timeoutMs) => {
      if (current !== null) {
        return Promise.resolve(current);
      }
      return new Promise((resolve) => {
        const waiter = (element: HTMLElement): void => {
          clearTimeout(timer);
          resolve(element);
        };
        const timer = setTimeout(() => {
          waiters = waiters.filter((candidate) => candidate !== waiter);
          resolve(null);
        }, timeoutMs);
        waiters.push(waiter);
      });
    },
  };
}
