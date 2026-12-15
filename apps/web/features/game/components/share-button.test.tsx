import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { LINK_COPIED_MS, ShareButton } from './share-button';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** The parts of `navigator` the button uses; a test leaves `share` out for a browser without one. */
function stubNavigator(fields: {
  share?: () => Promise<void>;
  clipboard: { writeText: () => Promise<void> };
}): void {
  vi.stubGlobal('navigator', fields);
}

async function click(): Promise<void> {
  await act(async () => {
    screen.getByRole('button').click();
    await Promise.resolve();
  });
}

describe('ShareButton', () => {
  it('copies the page address and says "Link copied" for a moment', async () => {
    vi.useFakeTimers();
    const writeText = vi.fn(() => Promise.resolve());
    stubNavigator({ clipboard: { writeText } });
    render(<ShareButton title="Block Drop" />);

    await click();
    expect(writeText).toHaveBeenCalledWith(window.location.href);
    expect(screen.getByRole('button').textContent).toBe('Link copied');

    act(() => {
      vi.advanceTimersByTime(LINK_COPIED_MS);
    });
    expect(screen.getByRole('button').textContent).toBe('Share');
  });

  it('opens the share sheet when the browser has one', async () => {
    const share = vi.fn(() => Promise.resolve());
    const writeText = vi.fn(() => Promise.resolve());
    stubNavigator({ share, clipboard: { writeText } });
    render(<ShareButton title="Block Drop" />);

    await click();
    expect(share).toHaveBeenCalledWith({ title: 'Block Drop', url: window.location.href });
    expect(writeText).not.toHaveBeenCalled();
    expect(screen.getByRole('button').textContent).toBe('Share');
  });

  it('does nothing more when the visitor closes the share sheet', async () => {
    const share = vi.fn(() => Promise.reject(new DOMException('Closed', 'AbortError')));
    const writeText = vi.fn(() => Promise.resolve());
    stubNavigator({ share, clipboard: { writeText } });
    render(<ShareButton title="Block Drop" />);

    await click();
    expect(writeText).not.toHaveBeenCalled();
  });
});
