import { render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { CategoryCard, gamesCountLabel } from './category-card';
import { ContentPanel } from './content-panel';
import { HorizontalStrip } from './horizontal-strip';
import { SectionHeader } from './section-header';

describe('SectionHeader', () => {
  it('is an h2 with its link on the right', () => {
    render(<SectionHeader title="New this week" link={{ href: '/new-games', label: 'See all' }} />);
    expect(screen.getByRole('heading', { level: 2, name: 'New this week' })).toBeDefined();
    expect(screen.getByRole('link', { name: 'See all' }).getAttribute('href')).toBe('/new-games');
  });

  it('has no link unless given one', () => {
    render(<SectionHeader title="Trending now" headingId="trending" />);
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getByRole('heading').id).toBe('trending');
  });
});

describe('CategoryCard', () => {
  it('links to the category with its name and number of games', () => {
    render(
      <CategoryCard category={{ slug: 'puzzle', name: 'Puzzle', colorHue: 200, gamesCount: 24 }} />,
    );
    const link = screen.getByRole('link');
    expect(link.getAttribute('href')).toBe('/category/puzzle');
    expect(link.textContent).toBe('Puzzle24 games');
  });

  it('takes its colours from the category hue', () => {
    render(
      <CategoryCard category={{ slug: 'puzzle', name: 'Puzzle', colorHue: 200, gamesCount: 1 }} />,
    );
    const link = screen.getByRole('link');
    expect(link.className).toContain('bg-tint');
    expect(link.style.getPropertyValue('--hue')).toBe('200');
    expect(link.querySelector('.bg-swatch')).not.toBeNull();
  });

  it('uses surface colours for a category without a hue', () => {
    render(
      <CategoryCard category={{ slug: 'misc', name: 'Misc', colorHue: null, gamesCount: 3 }} />,
    );
    expect(screen.getByRole('link').className).toContain('bg-surf2');
  });

  it('counts one game in the singular', () => {
    expect(gamesCountLabel(1)).toBe('1 game');
    expect(gamesCountLabel(0)).toBe('0 games');
  });
});

describe('HorizontalStrip', () => {
  it('is a named region keyboard users can reach, holding a list', async () => {
    render(
      <>
        <button type="button">Before</button>
        <HorizontalStrip label="New this week">
          <li>One</li>
          <li>Two</li>
        </HorizontalStrip>
      </>,
    );
    const strip = screen.getByRole('region', { name: 'New this week' });
    expect(strip.className).toContain('overflow-x-auto');
    expect(screen.getAllByRole('listitem')).toHaveLength(2);

    await userEvent.click(screen.getByRole('button', { name: 'Before' }));
    await userEvent.tab();
    expect(document.activeElement).toBe(strip);
  });
});

describe('ContentPanel', () => {
  it('lays out its blocks', () => {
    render(
      <ContentPanel>
        <section>Intro</section>
        <section>Make games?</section>
      </ContentPanel>,
    );
    expect(screen.getByText('Intro').parentElement?.className).toContain('rounded-3xl');
  });
});
