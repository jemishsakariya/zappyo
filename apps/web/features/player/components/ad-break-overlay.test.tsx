import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { AdBreakOverlay } from './ad-break-overlay';

function Stage({ isBreak }: { isBreak: boolean }) {
  return (
    <div data-testid="stage">
      <button type="button">Inside the player</button>
      {isBreak ? <AdBreakOverlay bindContainer={vi.fn()} /> : null}
    </div>
  );
}

describe('AdBreakOverlay', () => {
  it('takes the focus from the player while it shows, and gives it back after', () => {
    const view = render(<Stage isBreak={false} />);
    const inside = screen.getByRole('button', { name: 'Inside the player' });
    inside.focus();

    view.rerender(<Stage isBreak />);
    const overlay = screen.getByRole('region', { name: 'Advertisement' });
    expect(document.activeElement).toBe(overlay);
    expect(overlay.textContent).toBe('Advertisement');

    view.rerender(<Stage isBreak={false} />);
    expect(document.activeElement).toBe(inside);
  });

  it('leaves the focus alone when the visitor is elsewhere on the page', () => {
    const view = render(
      <>
        <input aria-label="Search" />
        <Stage isBreak={false} />
      </>,
    );
    const search = screen.getByRole('textbox', { name: 'Search' });
    search.focus();
    view.rerender(
      <>
        <input aria-label="Search" />
        <Stage isBreak />
      </>,
    );
    expect(document.activeElement).toBe(search);
  });
});
