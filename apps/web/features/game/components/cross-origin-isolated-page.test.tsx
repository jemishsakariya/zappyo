import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { keepIsolatedPageInItsDocument } from '../lib/isolated-page-navigation';

import { CrossOriginIsolatedPage } from './cross-origin-isolated-page';

vi.mock('../lib/isolated-page-navigation', () => ({
  keepIsolatedPageInItsDocument: vi.fn(),
}));

describe('CrossOriginIsolatedPage', () => {
  it('draws nothing, keeps the page in its document while shown, and lets go when it goes', () => {
    const leave = vi.fn();
    vi.mocked(keepIsolatedPageInItsDocument).mockReturnValue(leave);
    const { container, unmount } = render(<CrossOriginIsolatedPage />);

    expect(container.innerHTML).toBe('');
    expect(keepIsolatedPageInItsDocument).toHaveBeenCalledWith(window);
    expect(leave).not.toHaveBeenCalled();
    unmount();
    expect(leave).toHaveBeenCalledTimes(1);
  });
});
