'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { createContext, use, useEffect, useMemo, useState, type JSX, type ReactNode } from 'react';

import { Breadcrumb, type BreadcrumbItem } from '@zappyo/ui';

import { NAVIGATION, activeItem } from '@/lib/navigation';

/*
 * The breadcrumbs in the top bar (kyp/adminpanel/ui-ux.md section 2): `Games / Car Racing / Builds`. The
 * first crumb is the sidebar item the page belongs to; a page deeper than its item adds the rest with
 * `<PageBreadcrumbs items={…} />`. The last crumb is plain text.
 */

/** The trail for a path: the sidebar item it belongs to, then what the page added. */
export function breadcrumbTrail(
  pathname: string,
  extra: readonly BreadcrumbItem[],
): BreadcrumbItem[] {
  const item = activeItem(NAVIGATION, pathname);
  if (item === null) {
    return [...extra];
  }
  if (item.href === pathname && extra.length === 0) {
    return [{ label: item.label }];
  }
  return [{ label: item.label, href: item.href }, ...extra];
}

type BreadcrumbsContextValue = {
  readonly extra: readonly BreadcrumbItem[];
  readonly setExtra: (items: readonly BreadcrumbItem[]) => void;
};

const BreadcrumbsContext = createContext<BreadcrumbsContextValue | null>(null);

/** Holds what the current page added to the trail. */
export function BreadcrumbsProvider({ children }: { children: ReactNode }): JSX.Element {
  const [extra, setExtra] = useState<readonly BreadcrumbItem[]>([]);
  const value = useMemo(() => ({ extra, setExtra }), [extra]);
  return <BreadcrumbsContext value={value}>{children}</BreadcrumbsContext>;
}

function useBreadcrumbsContext(): BreadcrumbsContextValue {
  const context = use(BreadcrumbsContext);
  if (context === null) {
    throw new Error('Breadcrumbs must be used inside BreadcrumbsProvider.');
  }
  return context;
}

/** The trail in the top bar. Nothing when the page belongs to no item and added nothing. */
export function PanelBreadcrumbs(): JSX.Element | null {
  const pathname = usePathname();
  const { extra } = useBreadcrumbsContext();
  const trail = breadcrumbTrail(pathname, extra);
  if (trail.length === 0) {
    return null;
  }
  return <Breadcrumb items={trail} linkComponent={Link} className="min-w-0 truncate" />;
}

/** Put in a page to add crumbs after its sidebar item, for example the name of the item being edited. */
export function PageBreadcrumbs({ items }: { items: readonly BreadcrumbItem[] }): null {
  const { setExtra } = useBreadcrumbsContext();
  // `items` keeps its identity while the page stays (it comes from the server render), so this runs on
  // arrival and when the page changes.
  useEffect(() => {
    setExtra(items);
    return () => {
      setExtra([]);
    };
  }, [items, setExtra]);
  return null;
}
