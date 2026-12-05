'use client';

import {
  createContext,
  useContext,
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
} from '../lib/sidebar-storage';

/*
 * How the sidebar shows (ui-ux-design-system.md 6): a drawer below 640px; above, open or the rail — the
 * saved choice if there is one, else open from 900px. The open/rail state lives on `<html data-sidebar>`
 * (set before paint by the sidebar script), so CSS draws the right width before React runs; this module
 * only reads and changes it.
 */

export type SidebarMode = 'drawer' | SidebarState;

const PHONE_QUERY = '(width < 640px)';
const DESKTOP_QUERY = '(width >= 900px)';
const SIDEBAR_CHANGE_EVENT = 'zappyo:sidebar-change';

function readMode(): SidebarMode {
  if (window.matchMedia(PHONE_QUERY).matches) {
    return 'drawer';
  }
  const saved = document.documentElement.dataset[SIDEBAR_ATTRIBUTE];
  if (isSidebarState(saved)) {
    return saved;
  }
  return window.matchMedia(DESKTOP_QUERY).matches ? 'open' : 'rail';
}

function subscribe(onChange: () => void): () => void {
  const queries = [window.matchMedia(PHONE_QUERY), window.matchMedia(DESKTOP_QUERY)];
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
  return useSyncExternalStore(subscribe, readMode, serverSnapshot);
}

/** Switches between open and rail at once and remembers the choice on this device. */
function switchSidebar(current: SidebarState): void {
  const next: SidebarState = current === 'open' ? 'rail' : 'open';
  document.documentElement.dataset[SIDEBAR_ATTRIBUTE] = next;
  storeSidebar(window.localStorage, next);
  document.dispatchEvent(new Event(SIDEBAR_CHANGE_EVENT));
}

type SidebarContextValue = {
  /** Whether the phone drawer is open. Always false above 640px. */
  readonly drawerOpen: boolean;
  readonly setDrawerOpen: (open: boolean) => void;
  /** What the menu button does: opens the drawer on a phone, else switches open and rail. */
  readonly toggle: () => void;
};

const SidebarContext = createContext<SidebarContextValue | null>(null);

/** Shares the drawer state between the menu button in the header and the drawer. */
export function SidebarProvider({ children }: { children: ReactNode }): JSX.Element {
  const mode = useSidebarMode();
  const [drawerRequested, setDrawerOpen] = useState(false);
  // Widening the window past the phone size closes the drawer.
  const drawerOpen = drawerRequested && mode === 'drawer';

  const value = useMemo<SidebarContextValue>(
    () => ({
      drawerOpen,
      setDrawerOpen,
      toggle: () => {
        const current = readMode();
        if (current === 'drawer') {
          setDrawerOpen(true);
        } else {
          switchSidebar(current);
        }
      },
    }),
    [drawerOpen],
  );

  return <SidebarContext value={value}>{children}</SidebarContext>;
}

export function useSidebar(): SidebarContextValue {
  const context = useContext(SidebarContext);
  if (context === null) {
    throw new Error('useSidebar must be used inside SidebarProvider');
  }
  return context;
}
