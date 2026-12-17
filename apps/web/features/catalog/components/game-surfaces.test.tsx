import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { gameSummary } from '@/test/fixtures/game-summary';

import { GameCard } from './game-card';
import { GameGrid, TileGrid } from './game-grids';
import { GameCardSkeleton, GameGridSkeleton, TileGridSkeleton } from './game-skeletons';
import { GameTile } from './game-tile';
import { HeartMarker } from './heart-marker';
import { HeroSideTile } from './hero-side-tile';

const RATED = { likes: 46, dislikes: 4, likePercent: 92 };

describe('GameTile', () => {
  it('is one link to the game page, named by its title', () => {
    render(<GameTile game={gameSummary()} />);
    const link = screen.getByRole('link');
    expect(link.getAttribute('href')).toBe('/games/block-drop');
    expect(link.textContent).toContain('Block Drop');
    const image = screen.getByRole('presentation');
    expect(image.getAttribute('alt')).toBe('');
    expect(image.getAttribute('srcset')).toContain('/w320.webp 32w');
  });

  it('shows the badge the API gave, and none when it gave none', () => {
    const { rerender } = render(<GameTile game={gameSummary({ badge: 'NEW' })} />);
    expect(screen.getByText('New').className).toContain('bg-new-bg');
    rerender(<GameTile game={gameSummary({ badge: 'HOT' })} />);
    expect(screen.getByText('Hot').className).toContain('bg-acc2');
    rerender(<GameTile game={gameSummary({ badge: null })} />);
    expect(screen.queryByText(/^(New|Hot|Top)$/)).toBeNull();
  });

  it('uses the large badge and label on a 2×2 tile', () => {
    render(<GameTile game={gameSummary({ badge: 'TOP' })} size="2x2" />);
    expect(screen.getByRole('link').dataset.size).toBe('2x2');
    expect(screen.getByText('Top').className).toContain('text-badge-lg');
  });

  it('fills the box with the category swatch, or a surface colour without a category colour', () => {
    const { container, rerender } = render(<GameTile game={gameSummary({ thumbnailUrl: null })} />);
    const box = container.querySelector<HTMLElement>('.bg-swatch');
    expect(box?.style.getPropertyValue('--hue')).toBe('200');
    expect(container.querySelector('img')).toBeNull();
    rerender(<GameTile game={gameSummary({ primaryCategory: null })} />);
    expect(container.querySelector('.bg-surf2')).not.toBeNull();
  });
});

describe('HeroSideTile', () => {
  it('links to the game with a large badge', () => {
    render(<HeroSideTile game={gameSummary({ badge: 'NEW' })} />);
    expect(screen.getByRole('link').getAttribute('href')).toBe('/games/block-drop');
    expect(screen.getByText('New').className).toContain('text-badge-lg');
  });
});

describe('GameCard', () => {
  it.each([
    ['HOT', 'Hot'],
    ['TOP', 'Top'],
    ['NEW', 'New'],
  ] as const)('shows the %s badge the API gave, and only that one (P7-FE-07)', (badge, label) => {
    render(<GameCard game={gameSummary({ badge })} />);
    expect(screen.getAllByText(/^(New|Hot|Top)$/).map((element) => element.textContent)).toEqual([
      label,
    ]);
  });

  it('is one link with the title, and shows no rating when the API gives none', () => {
    render(<GameCard game={gameSummary()} />);
    expect(screen.getByRole('link').getAttribute('href')).toBe('/games/block-drop');
    expect(screen.getByRole('link').textContent).toContain('Block Drop');
    expect(screen.queryByLabelText(/liked/)).toBeNull();
  });

  it('shows the real share of likes when the API gives a rating', () => {
    render(<GameCard game={gameSummary({ rating: RATED })} />);
    expect(screen.getByLabelText('92% liked').textContent).toBe('92%');
  });

  it('writes "Category · rating" on the strip card, without the dot when there is no rating', () => {
    const { rerender } = render(<GameCard game={gameSummary({ rating: RATED })} variant="strip" />);
    expect(screen.getByRole('link').textContent).toContain('Puzzle·92%');
    rerender(<GameCard game={gameSummary()} variant="strip" />);
    expect(screen.getByRole('link').textContent).not.toContain('·');
  });

  it('draws the marker beside the link, not inside it', () => {
    render(<GameCard game={gameSummary()} marker={<HeartMarker />} />);
    const heart = screen.getByRole('img', { name: 'In your favorites' });
    expect(screen.getByRole('link').contains(heart)).toBe(false);
  });
});

describe('grids', () => {
  const games = [
    gameSummary({ slug: 'a', title: 'A' }),
    gameSummary({ slug: 'b', title: 'B' }),
    gameSummary({ slug: 'c', title: 'C' }),
  ];

  it('spans two columns and two rows for the large positions only', () => {
    render(<TileGrid games={games} largeTilePositions={[1]} />);
    const cells = screen.getAllByRole('listitem');
    expect(cells.map((cell) => cell.classList.contains('col-span-2'))).toEqual([
      false,
      true,
      false,
    ]);
    expect(cells[1]?.className).toContain('row-span-2');
    expect(screen.getByRole('list').style.getPropertyValue('--tile')).toBe('118px');
  });

  it('lists one card per game, in order', () => {
    render(<GameGrid games={games} />);
    expect(screen.getAllByRole('link').map((link) => link.textContent)).toEqual(['A', 'B', 'C']);
  });
});

describe('skeletons', () => {
  it('draw the asked number of tiles and cards in a named busy region', () => {
    render(
      <>
        <TileGridSkeleton count={5} label="Loading trending" />
        <GameGridSkeleton count={4} />
      </>,
    );
    expect(screen.getByRole('status', { name: 'Loading trending' }).children).toHaveLength(5);
    expect(screen.getByRole('status', { name: 'Loading games' }).children).toHaveLength(4);
  });

  it('have the shape of what they stand in for', () => {
    const { container } = render(
      <>
        <GameCardSkeleton />
        <GameCardSkeleton variant="strip" />
      </>,
    );
    expect(container.querySelectorAll('.aspect-4\\/3')).toHaveLength(1);
    expect(container.querySelector('.aspect-16\\/10')?.parentElement?.className).toContain('w-55');
  });
});
