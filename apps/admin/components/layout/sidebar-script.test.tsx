import { render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { SidebarScript } from './sidebar-script';
import { SIDEBAR_STORAGE_KEY } from './sidebar-storage';

function runScript(): void {
  const { container } = render(<SidebarScript nonce="n" />);
  const script = container.querySelector('script');
  expect(script?.getAttribute('nonce')).toBe('n');
  window.eval(script?.textContent ?? '');
}

afterEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.sidebar;
});

describe('SidebarScript', () => {
  it('applies a saved choice before paint', () => {
    localStorage.setItem(SIDEBAR_STORAGE_KEY, 'rail');
    runScript();
    expect(document.documentElement.dataset.sidebar).toBe('rail');
  });

  it('leaves the choice to the screen width when nothing (or nonsense) is saved', () => {
    runScript();
    expect(document.documentElement.dataset.sidebar).toBeUndefined();
    localStorage.setItem(SIDEBAR_STORAGE_KEY, 'wide');
    runScript();
    expect(document.documentElement.dataset.sidebar).toBeUndefined();
  });
});
