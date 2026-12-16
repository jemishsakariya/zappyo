'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback } from 'react';

import { OPEN_ITEM_PARAMETER } from '@/lib/routes';

/** The item whose drawer is open over a list, kept in the URL as `?open={id}`. */
export type OpenItem = {
  /** The open item's id, or `null` when no drawer is open. */
  readonly openId: string | null;
  /** Opens the item's drawer: a history entry, so Back closes it again. */
  readonly open: (itemId: string) => void;
  /** Closes the drawer, keeping the list's page, sort, search and filters. */
  readonly close: () => void;
};

/** The query string `search` with `open` set to `itemId`, or without it for `null`. */
export function withOpenParameter(search: string, itemId: string | null): string {
  const next = new URLSearchParams(search);
  if (itemId === null) {
    next.delete(OPEN_ITEM_PARAMETER);
  } else {
    next.set(OPEN_ITEM_PARAMETER, itemId);
  }
  return next.toString();
}

/**
 * The drawer of an inbox (BE-0028): the staff emails link to `/inbox/contact?open={id}`, so the open item
 * lives in the URL beside the table state, and closing it lands on the list where the admin was.
 */
export function useOpenItem(): OpenItem {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const search = searchParams.toString();
  const openId = searchParams.get(OPEN_ITEM_PARAMETER);

  const go = useCallback(
    (itemId: string | null, history: 'push' | 'replace') => {
      const next = withOpenParameter(search, itemId);
      const href = next === '' ? pathname : `${pathname}?${next}`;
      if (history === 'push') {
        router.push(href, { scroll: false });
      } else {
        router.replace(href, { scroll: false });
      }
    },
    [pathname, router, search],
  );

  return {
    openId: openId === '' ? null : openId,
    open: useCallback((itemId: string) => go(itemId, 'push'), [go]),
    close: useCallback(() => go(null, 'replace'), [go]),
  };
}
