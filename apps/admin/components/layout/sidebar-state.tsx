'use client';

import {
  createContext,
  use,
  useMemo,
  useState,
  useSyncExternalStore,
  type JSX,
  type ReactNode,
} from 'react';

import {
  isSidebarState,
  SIDEBAR_ATTRIBUTE,
  storeSidebar,
  type SidebarState,
} from './sidebar-storage';

/*
 * How the sidebar shows (kyp/adminpanel/ui-ux.md section 14): below 1024px it is an overlay opened from
 * the top bar; from 1024px it is open or icons only — the saved choice if there is one, else open from
 * 1280px. The open/icons state lives on `<html data-sidebar>` (set before paint by the sidebar script), so
 * CSS draws the right width before React runs; this module only reads and changes it.
 */

export type SidebarMode = 'overlay' | SidebarState;

const OVERLAY_QUERY = '(width < 64rem)';
const WIDE_QUERY = '(width >= 80rem)';
const SIDEBAR_CHANGE_EVENT = 'zappyo:admin-sidebar-change';

export function readSidebarMode(): SidebarMode {
  if (window.matchMedia(OVERLAY_QUERY).matches) {
    return 'overlay';
  }
  const saved = document.documentElement.dataset[SIDEBAR_ATTRIBUTE];
  if (isSidebarState(saved)) {
    return saved;
  }
  return window.matchMedia(WIDE_QUERY).matches ? 'open' : 'rail';
}

function subscribe(onChange: () => void): () => void {
  const queries = [window.matchMedia(OVERLAY_QUERY), window.matchMedia(WIDE_QUERY)];
  for (const query of queries) {
    query.addEventListener('change', onChange);
  }
  document.addEventListener(SIDEBAR_CHANGE_EVENT, onChange);
  return () => {
    for (const query of queries) {
      query.removeEventListener('change', onChange);
    }
    document.removeEventListener(SIDEBAR_CHANGE_EVENT, onChange);
  };
}

/** On the server the screen width and the saved choice are not known. */
function serverSnapshot(): null {
  return null;
}

/** The current mode, or `null` before hydration. */
export function useSidebarMode(): SidebarMode | null {
  return useSyncExternalStore(subscribe, readSidebarMode, serverSnapshot);
}

/** Switches between open and icons at once and remembers the choice in this browser. */
function switchSidebar(current: SidebarState): void {
  const next: SidebarState = current === 'open' ? 'rail' : 'open';
  document.documentElement.dataset[SIDEBAR_ATTRIBUTE] = next;
  storeSidebar(window.localStorage, next);
  document.dispatchEvent(new Event(SIDEBAR_CHANGE_EVENT));
}

type SidebarContextValue = {
  /** Whether the overlay is open. Always false from 1024px. */
  readonly overlayOpen: boolean;
  readonly setOverlayOpen: (open: boolean) => void;
  /** What the menu button does: opens the overlay below 1024px, else switches open and icons. */
  readonly toggle: () => void;
};

const SidebarContext = createContext<SidebarContextValue | null>(null);

/** Shares the overlay state between the menu button in the top bar and the overlay. */
export function SidebarProvider({ children }: { children: ReactNode }): JSX.Element {
  const mode = useSidebarMode();
  const [overlayRequested, setOverlayOpen] = useState(false);
  // Widening the window past 1024px closes the overlay.
  const overlayOpen = overlayRequested && mode === 'overlay';

  const value = useMemo<SidebarContextValue>(
    () => ({
      overlayOpen,
      setOverlayOpen,
      toggle: () => {
        const current = readSidebarMode();
        if (current === 'overlay') {
          setOverlayOpen(true);
        } else {
          switchSidebar(current);
        }
      },
    }),
    [overlayOpen],
  );

  return <SidebarContext value={value}>{children}</SidebarContext>;
}

export function useSidebar(): SidebarContextValue {
  const context = use(SidebarContext);
  if (context === null) {
    throw new Error('useSidebar must be used inside SidebarProvider');
  }
  return context;
}
