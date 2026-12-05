import { useSyncExternalStore } from 'react';
import { vi } from 'vitest';

/*
 * An in-memory stand-in for `next/navigation` in component tests: `push` and `replace` change the URL,
 * and `useSearchParams` and `usePathname` re-render on every change, like the real ones. Use it with
 * `vi.mock('next/navigation', () => import('@/test/memory-router'))`, then drive and read
 * `memoryRouter` in the test.
 */

const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

let url = new URL('http://admin.test/');
let search = new URLSearchParams();

function go(href: string): void {
  url = new URL(href, url);
  search = new URLSearchParams(url.search);
  for (const listener of listeners) {
    listener();
  }
}

export const memoryRouter = {
  push: vi.fn(go),
  replace: vi.fn(go),
  /** Starts again at `path` (with its query string) and forgets the calls. */
  reset(path: string): void {
    url = new URL(path, 'http://admin.test');
    search = new URLSearchParams(url.search);
    memoryRouter.push.mockClear();
    memoryRouter.replace.mockClear();
  },
  /** The current path and query string, as a link would show it. */
  current(): string {
    return `${url.pathname}${url.search}`;
  },
};

export function useRouter(): { push: (href: string) => void; replace: (href: string) => void } {
  return { push: memoryRouter.push, replace: memoryRouter.replace };
}

export function usePathname(): string {
  return useSyncExternalStore(subscribe, () => url.pathname);
}

export function useSearchParams(): URLSearchParams {
  return useSyncExternalStore(subscribe, () => search);
}
