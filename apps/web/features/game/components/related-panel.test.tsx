import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { gameSummary } from '@/test/fixtures/game-summary';

import { relatedMeta, RelatedPanel } from './related-panel';

describe('RelatedPanel', () => {
  it('lists "More like this" as links to the games', () => {
    render(
      <RelatedPanel
        games={[
          gameSummary({ slug: 'word-weaver', title: 'Word Weaver', playsCount: 2_300_000 }),
          gameSummary({ slug: 'maze-mice', title: 'Maze Mice' }),
        ]}
      />,
    );
    expect(screen.getByRole('heading', { name: 'More like this' })).toBeDefined();
    const links = screen.getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/games/word-weaver',
      '/games/maze-mice',
    ]);
    expect(links[0]?.textContent).toBe('Word Weaver2.3M plays');
  });

  it('draws nothing without games', () => {
    const { container } = render(<RelatedPanel games={[]} />);
    expect(container.innerHTML).toBe('');
  });

  it('gives only the facts a game has', () => {
    expect(relatedMeta(gameSummary())).toBe('');
    expect(
      relatedMeta(
        gameSummary({
          playsCount: 1200,
          rating: { likes: 9, dislikes: 1, likePercent: 90 },
        }),
      ),
    ).toBe('90% liked · 1.2K plays');
  });
});
