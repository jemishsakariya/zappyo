import { render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { THEME_STORAGE_KEY } from '../lib/theme-storage';
import { ThemeScript } from './theme-script';

/** Runs the inline script the way the browser would, against the test document. */
function runScript(): void {
  const { container } = render(<ThemeScript nonce="abc" />);
  const script = container.querySelector('script');
  expect(script?.getAttribute('nonce')).toBe('abc');
  // jsdom does not run inline scripts, so run our own script text in the page's global scope.
  window.eval(script?.textContent ?? '');
}

function preferLight(light: boolean): void {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: light && query.includes('light') }));
}

afterEach(() => {
  window.localStorage.clear();
  document.documentElement.dataset.theme = 'dark';
  vi.unstubAllGlobals();
});

describe('ThemeScript', () => {
  it('uses the saved choice first', () => {
    preferLight(false);
    window.localStorage.setItem(THEME_STORAGE_KEY, 'light');
    runScript();
    expect(document.documentElement.dataset.theme).toBe('light');
  });

  it('follows the system setting when nothing is saved', () => {
    preferLight(true);
    runScript();
    expect(document.documentElement.dataset.theme).toBe('light');
  });

  it('keeps dark when the system prefers dark and ignores an invalid saved value', () => {
    preferLight(false);
    window.localStorage.setItem(THEME_STORAGE_KEY, 'purple');
    runScript();
    expect(document.documentElement.dataset.theme).toBe('dark');
  });
});
