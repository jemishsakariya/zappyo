'use client';

import { useEffect, useRef, type JSX } from 'react';

type AdBreakOverlayProps = {
  /** The box's `ref`: where a host-drawn break (the `test` provider) is drawn. */
  readonly bindContainer: (element: HTMLElement | null) => void;
};

/**
 * The in-game ad break on the stage (P5-FE-08): drawn inside the player's box, so it covers the game, also
 * in fullscreen, and never the page around it. It is labelled "Advertisement" and takes the keyboard
 * focus while it shows when the visitor was in the player (also when the stage moves the focus to a new
 * screen, through `data-player-overlay-focus`); the focus goes back when it ends.
 */
export function AdBreakOverlay({ bindContainer }: AdBreakOverlayProps): JSX.Element {
  const regionRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const region = regionRef.current;
    const active = document.activeElement;
    const stage = region?.parentElement ?? null;
    const isFocusInPlayer =
      active === null || active === document.body || (stage?.contains(active) ?? false);
    if (region === null || !isFocusInPlayer) {
      return undefined;
    }
    region.focus();
    return () => {
      if (active instanceof HTMLElement && active.isConnected) {
        active.focus();
      }
    };
  }, []);

  return (
    <div
      ref={regionRef}
      role="region"
      aria-label="Advertisement"
      tabIndex={-1}
      data-ad-break=""
      data-player-overlay-focus=""
      className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-2 bg-stage p-4 text-white outline-none"
    >
      <span className="label-mono-xs text-white/80">Advertisement</span>
      <div
        ref={bindContainer}
        data-testid="ad-break-box"
        className="relative h-[min(250px,70%)] w-[min(300px,90%)]"
      />
    </div>
  );
}
