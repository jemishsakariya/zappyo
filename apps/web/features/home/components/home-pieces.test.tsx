import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { gameSummary } from '@/test/fixtures/game-summary';

import { ContinueCard } from './continue-card';
import { Hero } from './hero';
import { MostPlayedRow, mostPlayedMeta } from './most-played-row';

describe('Hero', () => {
  it('is one link to the game with the label, category, title, description and Play now', () => {
    render(<Hero game={gameSummary()} label="Game of the week" imageUrl={null} />);
    const links = screen.getAllByRole('link');
    expect(links).toHaveLength(1);
    expect(links[0]?.getAttribute('href')).toBe('/games/block-drop');
    expect(links[0]?.textContent).toContain('Game of the week · Puzzle');
    expect(links[0]?.textContent).toContain('Block Drop');
    expect(links[0]?.textContent).toContain('Stack falling blocks and clear lines.');
    expect(links[0]?.textContent).toContain('Play now');
  });

  it('shows plays only once they are counted', () => {
    const { rerender } = render(<Hero game={gameSummary()} label="Hot" imageUrl={null} />);
    expect(screen.queryByText(/plays/)).toBeNull();
    rerender(<Hero game={gameSummary({ playsCount: 133_000 })} label="Hot" imageUrl={null} />);
    expect(screen.getByText('133K plays')).toBeDefined();
  });

  it('draws the featured image first, with priority, or the thumbnail without one', () => {
    const featured = 'https://assets.example.test/media/2026/12/hero/w1280.webp';
    const { container, rerender } = render(
      <Hero game={gameSummary()} label="Hot" imageUrl={featured} />,
    );
    expect(container.querySelector('img')?.getAttribute('srcset')).toContain('/hero/w640.webp');
    expect(container.querySelector('img')?.getAttribute('fetchpriority')).toBe('high');
    rerender(<Hero game={gameSummary()} label="Hot" imageUrl={null} />);
    expect(container.querySelector('img')?.getAttribute('srcset')).toContain('/block-drop/');
  });
});

describe('ContinueCard', () => {
  it('links to the game with its title and category', () => {
    render(<ContinueCard game={gameSummary()} />);
    const link = screen.getByRole('link');
    expect(link.getAttribute('href')).toBe('/games/block-drop');
    expect(link.textContent).toBe('Block DropPuzzle');
  });
});

describe('MostPlayedRow', () => {
  it('links to the game with its rank', () => {
    render(<MostPlayedRow rank={3} game={gameSummary({ playsCount: 4_900_000 })} />);
    const link = screen.getByRole('link');
    expect(link.getAttribute('href')).toBe('/games/block-drop');
    expect(link.textContent).toBe('3Block Drop4.9M plays · Puzzle');
  });

  it('leaves out the plays before they are counted, and the category when there is none', () => {
    expect(mostPlayedMeta(gameSummary())).toBe('Puzzle');
    expect(mostPlayedMeta(gameSummary({ primaryCategory: null }))).toBe('');
  });
});
