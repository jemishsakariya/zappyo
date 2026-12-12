import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useFullPageLoad } from './use-full-page-load';

const navigation = vi.hoisted(() => ({ loadPage: vi.fn<(url: string) => void>() }));
vi.mock('@/lib/browser-navigation', () => navigation);

function loadedAt(path: string): void {
  vi.spyOn(performance, 'getEntriesByType').mockReturnValue([
    navigationEntry(`${window.location.origin}${path}`),
  ]);
}

beforeEach(() => {
  navigation.loadPage.mockReset();
  window.history.replaceState(null, '', '/games/g1/builds/b1/preview');
});

afterEach(() => {
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

describe('useFullPageLoad', () => {
  it('is true on the page the browser loaded', () => {
    loadedAt('/games/g1/builds/b1/preview');
    expect(renderHook(() => useFullPageLoad()).result.current).toBe(true);
    expect(navigation.loadPage).not.toHaveBeenCalled();
  });

  it('is true when the browser does not say where it loaded the page', () => {
    vi.spyOn(performance, 'getEntriesByType').mockReturnValue([]);
    expect(renderHook(() => useFullPageLoad()).result.current).toBe(true);
  });

  it('loads the page again in full when it was reached by a route change', () => {
    loadedAt('/games/g1/builds/b1');
    expect(renderHook(() => useFullPageLoad()).result.current).toBe(false);
    expect(navigation.loadPage).toHaveBeenCalledWith(
      `${window.location.origin}/games/g1/builds/b1/preview`,
    );
  });
});

/** The browser's record of where it loaded the page. */
function navigationEntry(name: string): PerformanceEntry {
  return { name, entryType: 'navigation', startTime: 0, duration: 0, toJSON: () => ({ name }) };
}
