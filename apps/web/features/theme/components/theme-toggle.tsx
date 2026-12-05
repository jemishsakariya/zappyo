'use client';

import { Moon, Sun } from 'lucide-react';
import { useSyncExternalStore, type JSX } from 'react';

import { IconButton } from '@zappyo/ui';

import { oppositeTheme, storeTheme, type Theme } from '../lib/theme-storage';

/** Fired on the document when the theme changes in this tab. */
const THEME_CHANGE_EVENT = 'zappyo:theme-change';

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

/** Switches the page to a theme at once and remembers the choice on this device. */
function applyTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
  storeTheme(window.localStorage, theme);
  document.dispatchEvent(new Event(THEME_CHANGE_EVENT));
}

/** The header button that switches between dark and light. */
export function ThemeToggle(): JSX.Element {
  const theme = useSyncExternalStore(subscribe, readDocumentTheme, serverSnapshot);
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
