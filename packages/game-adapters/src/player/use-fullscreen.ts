'use client';

/**
 * Fullscreen for the player container (kyp/frontend/game-player.md section 8):
 *
 * - The container goes fullscreen, not the iframe, so our overlays (the exit control, the rotate prompt)
 *   stay on top of the game.
 * - Where the Fullscreen API is missing or refused (iPhone Safari), the container is fixed over the
 *   viewport instead ("fill the screen").
 * - On a phone, the orientation the game wants is locked; when the browser refuses, the rotate prompt
 *   shows while the device is held the other way.
 * - Esc leaves the browser's fullscreen by itself, and leaves the fill mode while the page has focus.
 */
import type { GameOrientation } from '@zappyo/validation';
import { useCallback, useEffect, useState, useSyncExternalStore, type RefObject } from 'react';

export type FullscreenMode = 'off' | 'native' | 'fill';

export interface FullscreenControls {
  readonly mode: FullscreenMode;
  /** The orientation lock was refused and the device is held the wrong way: show the rotate prompt. */
  readonly needsRotation: boolean;
  readonly enter: () => void;
  readonly exit: () => void;
  readonly toggle: () => void;
}

export interface FullscreenOptions {
  /** The orientation the game wants. */
  readonly orientation: GameOrientation;
  /** Only a phone locks the orientation. */
  readonly isPhone: boolean;
}

const LANDSCAPE_QUERY = '(orientation: landscape)';

function subscribeToOrientation(onChange: () => void): () => void {
  if (typeof window.matchMedia !== 'function') {
    return () => undefined;
  }
  const query = window.matchMedia(LANDSCAPE_QUERY);
  query.addEventListener('change', onChange);
  return () => {
    query.removeEventListener('change', onChange);
  };
}

function isLandscapeNow(): boolean {
  return typeof window.matchMedia === 'function'
    ? window.matchMedia(LANDSCAPE_QUERY).matches
    : true;
}

function isLandscapeOnServer(): boolean {
  return true;
}

/** Locks the screen to the game's orientation. False when the browser refuses or cannot. */
async function lockOrientation(orientation: 'LANDSCAPE' | 'PORTRAIT'): Promise<boolean> {
  try {
    await window.screen.orientation.lock(orientation === 'LANDSCAPE' ? 'landscape' : 'portrait');
    return true;
  } catch {
    // Refused (no fullscreen, a desktop browser) or no `screen.orientation` at all (Safari before 16.4).
    return false;
  }
}

function unlockOrientation(): void {
  try {
    window.screen.orientation.unlock();
  } catch {
    // Nothing was locked, or the browser has no orientation lock.
  }
}

export function useFullscreen(
  containerRef: RefObject<HTMLElement | null>,
  { orientation, isPhone }: FullscreenOptions,
): FullscreenControls {
  const [mode, setMode] = useState<FullscreenMode>('off');
  const [isLockRefused, setIsLockRefused] = useState(false);
  const isLandscape = useSyncExternalStore(
    subscribeToOrientation,
    isLandscapeNow,
    isLandscapeOnServer,
  );

  const exit = useCallback(() => {
    if (
      document.fullscreenElement !== null &&
      document.fullscreenElement === containerRef.current
    ) {
      document.exitFullscreen().catch(() => undefined);
    }
    unlockOrientation();
    setMode('off');
    setIsLockRefused(false);
  }, [containerRef]);

  const enter = useCallback(() => {
    const container = containerRef.current;
    if (container === null) {
      return;
    }
    const goFullscreen = async (): Promise<void> => {
      let entered: FullscreenMode = 'fill';
      if (document.fullscreenEnabled) {
        try {
          await container.requestFullscreen();
          entered = 'native';
        } catch {
          // Refused: fill the screen instead.
        }
      }
      setMode(entered);
      if (isPhone && orientation !== 'ANY') {
        setIsLockRefused(!(await lockOrientation(orientation)));
      }
    };
    goFullscreen().catch(() => undefined);
  }, [containerRef, isPhone, orientation]);

  // The browser's own controls (Esc, the back gesture) leave fullscreen without us.
  useEffect(() => {
    const onChange = (): void => {
      if (document.fullscreenElement === null) {
        setMode((current) => (current === 'native' ? 'off' : current));
        setIsLockRefused(false);
      }
    };
    document.addEventListener('fullscreenchange', onChange);
    return () => {
      document.removeEventListener('fullscreenchange', onChange);
    };
  }, []);

  useEffect(() => {
    if (mode !== 'fill') {
      return undefined;
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        exit();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [mode, exit]);

  // Leaving the page in fullscreen leaves it.
  useEffect(() => {
    const container = containerRef.current;
    return () => {
      if (container !== null && document.fullscreenElement === container) {
        document.exitFullscreen().catch(() => undefined);
      }
    };
  }, [containerRef]);

  const isWrongWay =
    orientation === 'LANDSCAPE' ? !isLandscape : orientation === 'PORTRAIT' && isLandscape;
  return {
    mode,
    needsRotation: mode !== 'off' && isLockRefused && isWrongWay,
    enter,
    exit,
    toggle: mode === 'off' ? enter : exit,
  };
}
