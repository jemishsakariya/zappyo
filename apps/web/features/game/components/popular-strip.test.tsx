import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { gameSummary } from '@/test/fixtures/game-summary';

import { POPULAR_STRIP_SIZE, PopularStrip } from './popular-strip';

function games(count: number) {
  return Array.from({ length: count }, (_, index) =>
    gameSummary({ slug: `game-${String(index)}`, title: `Game ${String(index)}` }),
  );
}

describe('PopularStrip', () => {
  it('shows the trending games without the page’s own, the first tile 2×2', () => {
    const { container } = render(<PopularStrip games={games(17)} currentSlug="game-3" />);
    expect(screen.getByRole('heading', { name: 'Popular right now' })).toBeDefined();
    const hrefs = screen.getAllByRole('link').map((link) => link.getAttribute('href'));
    expect(hrefs).toHaveLength(POPULAR_STRIP_SIZE);
    expect(hrefs).not.toContain('/games/game-3');
    expect(container.querySelector('li')?.className).toContain('col-span-2');
  });

  it('draws nothing when the page’s game is the only one', () => {
    const { container } = render(<PopularStrip games={games(1)} currentSlug="game-0" />);
    expect(container.innerHTML).toBe('');
  });
});
