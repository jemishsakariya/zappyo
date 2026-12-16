import { afterEach, describe, expect, it, vi } from 'vitest';

import { openPendingTab } from './open-tab';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('openPendingTab', () => {
  it('is null when the browser blocks the tab', () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    expect(openPendingTab()).toBeNull();
    expect(open).toHaveBeenCalledWith('', '_blank');
  });
});
