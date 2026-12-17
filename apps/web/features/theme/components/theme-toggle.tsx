'use client';

import { Moon, Sun } from 'lucide-react';
import { useEffect, useSyncExternalStore, type JSX } from 'react';

import { IconButton } from '@zappyo/ui';

import { applyTheme, restoreStoredTheme, THEME_CHANGE_EVENT } from '../lib/apply-theme';
import { oppositeTheme, type Theme } from '../lib/theme-storage';

function readDocumentTheme(): Theme {
  return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
}

function subscribe(onChange: () => void): () => void {
  document.addEventListener(THEME_CHANGE_EVENT, onChange);
  return () => {
    document.removeEventListener(THEME_CHANGE_EVENT, onChange);
  };
}

/** On the server the theme is not known yet (the saved choice lives on the device). */
function serverSnapshot(): null {
  return null;
}

/**
 * The header button that switches between dark and light. It is on every page, so it also applies the saved
 * choice on the pages where the inline theme script does not run (`restoreStoredTheme`).
 */
export function ThemeToggle(): JSX.Element {
  const theme = useSyncExternalStore(subscribe, readDocumentTheme, serverSnapshot);
  useEffect(() => {
    restoreStoredTheme();
  }, []);
  const nextTheme = theme === null ? null : oppositeTheme(theme);
  const label = nextTheme === null ? 'Switch theme' : `Switch to ${nextTheme} theme`;

  return (
    <IconButton
      aria-label={label}
      onClick={() => {
        applyTheme(oppositeTheme(readDocumentTheme()));
      }}
    >
      {theme === 'light' ? <Moon /> : <Sun />}
    </IconButton>
  );
}
