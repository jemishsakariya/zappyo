'use client';

import type { JSX } from 'react';

import { useSidebar, useSidebarMode } from './sidebar-state';

/** The menu button: three bars, 40×40. Opens the drawer on a phone; elsewhere switches open and rail. */
export function SidebarToggle(): JSX.Element {
  const mode = useSidebarMode();
  const { drawerOpen, toggle } = useSidebar();

  let expanded: boolean | undefined;
  if (mode === 'drawer') {
    expanded = drawerOpen;
  } else if (mode !== null) {
    expanded = mode === 'open';
  }

  return (
    <button
      type="button"
      aria-label="Toggle menu"
      aria-expanded={expanded}
      aria-controls={mode === 'drawer' ? undefined : 'site-sidebar'}
      onClick={toggle}
      className="relative flex size-10 shrink-0 cursor-pointer touch-target flex-col items-center justify-center gap-1 rounded-md bg-surf2"
    >
      <span className="h-0.5 w-4 rounded-pill bg-ink" />
      <span className="h-0.5 w-4 rounded-pill bg-ink" />
      <span className="h-0.5 w-4 rounded-pill bg-ink" />
    </button>
  );
}
