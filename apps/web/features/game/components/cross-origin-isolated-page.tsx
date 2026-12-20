'use client';

import { useEffect } from 'react';

import { keepIsolatedPageInItsDocument } from '../lib/isolated-page-navigation';

/**
 * Rendered on the game page of an isolated game only (FE-0035). It draws nothing: it keeps the page in a
 * document of its own, the one the isolation headers came with (`keepIsolatedPageInItsDocument`). Reached
 * by a client-side link, the page loads itself again; our links on it load the next page as a new document.
 */
export function CrossOriginIsolatedPage(): null {
  useEffect(() => keepIsolatedPageInItsDocument(window), []);
  return null;
}
