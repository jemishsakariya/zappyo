'use client';

import { PanelLeft } from 'lucide-react';
import type { JSX } from 'react';

import { IconButton } from '@zappyo/ui';

import { useSidebar, useSidebarMode } from './sidebar-state';

/** The menu button in the top bar: opens the overlay below 1024px; from 1024px switches open and icons. */
export function SidebarToggle(): JSX.Element {
  const mode = useSidebarMode();
  const { overlayOpen, toggle } = useSidebar();

  let expanded: boolean | undefined;
  if (mode === 'overlay') {
    expanded = overlayOpen;
  } else if (mode !== null) {
    expanded = mode === 'open';
  }

  return (
    <IconButton
      aria-label="Toggle menu"
      aria-expanded={expanded}
      aria-controls={mode === 'overlay' ? undefined : 'panel-sidebar'}
      onClick={toggle}
    >
      <PanelLeft />
    </IconButton>
  );
}
