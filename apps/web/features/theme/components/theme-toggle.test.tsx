import { render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';

import { THEME_STORAGE_KEY } from '../lib/theme-storage';
import { ThemeToggle } from './theme-toggle';

afterEach(() => {
  delete document.documentElement.dataset.theme;
  window.localStorage.clear();
});

describe('ThemeToggle', () => {
  it('switches the theme at once, saves the choice and updates its label', async () => {
    const user = userEvent.setup();
    document.documentElement.dataset.theme = 'dark';
    render(<ThemeToggle />);

    await user.click(screen.getByRole('button', { name: 'Switch to light theme' }));
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');
    expect(screen.getByRole('button', { name: 'Switch to dark theme' })).toBeDefined();

    await user.click(screen.getByRole('button', { name: 'Switch to dark theme' }));
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
  });

  it('applies the saved theme when the inline script did not run (a 404 drawn in the browser, P8-FE-04)', () => {
    document.documentElement.dataset.theme = 'dark';
    window.localStorage.setItem(THEME_STORAGE_KEY, 'light');
    render(<ThemeToggle />);

    expect(document.documentElement.dataset.theme).toBe('light');
    expect(screen.getByRole('button', { name: 'Switch to dark theme' })).toBeDefined();
  });

  it('keeps the page’s theme when nothing valid is saved', () => {
    document.documentElement.dataset.theme = 'dark';
    window.localStorage.setItem(THEME_STORAGE_KEY, 'purple');
    render(<ThemeToggle />);

    expect(document.documentElement.dataset.theme).toBe('dark');
  });
});
