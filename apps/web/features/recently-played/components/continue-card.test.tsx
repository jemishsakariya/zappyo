import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { gameSummary } from '@/test/fixtures/game-summary';

import { ContinueCard } from './continue-card';

describe('ContinueCard', () => {
  it('links to the game with its title and category', () => {
    render(<ContinueCard game={gameSummary()} />);
    const link = screen.getByRole('link');
    expect(link.getAttribute('href')).toBe('/games/block-drop');
    expect(link.textContent).toBe('Block DropPuzzle');
  });

  it('leaves out the category when the game has none', () => {
    render(<ContinueCard game={gameSummary({ primaryCategory: null })} />);
    expect(screen.getByRole('link').textContent).toBe('Block Drop');
  });
});
