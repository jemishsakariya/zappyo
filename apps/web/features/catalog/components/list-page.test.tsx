import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { routes } from '@/lib/routes';
import { gameSummary } from '@/test/fixtures/game-summary';

import { ListBanner } from './list-banner';
import { AD_SLOT_MIN_GAMES, ListPage, type ListPageProps } from './list-page';

vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));

function games(count: number) {
  return Array.from({ length: count }, (_, index) =>
    gameSummary({ slug: `game-${String(index + 1)}`, title: `Game ${String(index + 1)}` }),
  );
}

/** A category list on `page` of `totalPages`, sorted by `sort`. */
function categoryList(
  page: number,
  totalPages: number,
  overrides: Partial<ListPageProps> = {},
): ListPageProps {
  return {
    breadcrumb: [{ label: 'Home', href: routes.home() }, { label: 'Racing Games' }],
    title: 'Racing Games',
    description: 'Fast cars and tight corners.',
    hue: 60,
    sort: {
      current: 'new',
      hrefForSort: (sort) => routes.category('racing', { sort }),
    },
    games: games(3),
    pagination: {
      currentPage: page,
      totalPages,
      hrefForPage: (target) => routes.category('racing', { sort: 'new', page: target }),
    },
    empty: { title: 'No games here yet', description: 'Try another category.' },
    ...overrides,
  };
}

function pageLinks(): Array<[string, string | null]> {
  const nav = screen.getByRole('navigation', { name: 'Pagination' });
  return within(nav)
    .getAllByRole('link')
    .map((link) => [link.textContent, link.getAttribute('href')]);
}

describe('ListBanner', () => {
  it('shows the title as the h1, the description and the hue', () => {
    const { container } = render(
      <ListBanner title="New Games" description="The latest games added to the site." hue={135} />,
    );
    expect(screen.getByRole('heading', { level: 1, name: 'New Games' })).toBeDefined();
    expect(screen.getByText('The latest games added to the site.')).toBeDefined();
    const banner = container.firstElementChild;
    expect(banner?.getAttribute('style')).toContain('--hue: 135');
    expect(banner?.className).toContain('bg-tint');
  });

  it('uses the neutral colours without a hue, and draws no empty description', () => {
    const { container } = render(<ListBanner title="Games" hue={null} />);
    const banner = container.firstElementChild;
    expect(banner?.getAttribute('style')).toBeNull();
    expect(banner?.className).toContain('bg-surf2');
    expect(container.querySelector('p')).toBeNull();
  });
});

describe('ListPage', () => {
  it('draws the breadcrumb, the banner and the games', () => {
    render(<ListPage {...categoryList(1, 3)} />);
    const breadcrumb = screen.getByRole('navigation', { name: 'Breadcrumb' });
    expect(within(breadcrumb).getByRole('link', { name: 'Home' }).getAttribute('href')).toBe('/');
    expect(screen.getByRole('heading', { level: 1, name: 'Racing Games' })).toBeDefined();
    expect(screen.getByRole('link', { name: /Game 1/ }).getAttribute('href')).toBe('/games/game-1');
  });

  it('links each sort to the same list at page 1, keeping the slug, and marks the current one', () => {
    render(<ListPage {...categoryList(2, 3)} />);
    const sorts = screen.getByRole('navigation', { name: 'Sort games' });
    const links = within(sorts).getAllByRole('link');
    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Popular', '/category/racing'],
      ['Newest', '/category/racing?sort=new'],
      ['Top rated', '/category/racing?sort=rated'],
    ]);
    expect(within(sorts).getByRole('link', { name: 'Newest' }).getAttribute('aria-current')).toBe(
      'true',
    );
  });

  it('has no sort switch on a list with one order', () => {
    render(<ListPage {...categoryList(1, 1, { sort: undefined })} />);
    expect(screen.queryByRole('navigation', { name: 'Sort games' })).toBeNull();
  });

  it('links the pages correctly on the first page', () => {
    render(<ListPage {...categoryList(1, 3)} />);
    expect(pageLinks()).toEqual([
      ['1', '/category/racing?sort=new'],
      ['2', '/category/racing?sort=new&page=2'],
      ['3', '/category/racing?sort=new&page=3'],
      ['Next →', '/category/racing?sort=new&page=2'],
    ]);
  });

  it('links the pages correctly on a middle page', () => {
    render(<ListPage {...categoryList(2, 3)} />);
    expect(pageLinks()).toEqual([
      ['← Previous', '/category/racing?sort=new'],
      ['1', '/category/racing?sort=new'],
      ['2', '/category/racing?sort=new&page=2'],
      ['3', '/category/racing?sort=new&page=3'],
      ['Next →', '/category/racing?sort=new&page=3'],
    ]);
  });

  it('links the pages correctly on the last page', () => {
    render(<ListPage {...categoryList(3, 3)} />);
    expect(pageLinks()).toEqual([
      ['← Previous', '/category/racing?sort=new&page=2'],
      ['1', '/category/racing?sort=new'],
      ['2', '/category/racing?sort=new&page=2'],
      ['3', '/category/racing?sort=new&page=3'],
    ]);
  });

  it('is a 404 beyond the last page, but not on page 1 of an empty list', () => {
    expect(() => render(<ListPage {...categoryList(4, 3)} />)).toThrow('NEXT_NOT_FOUND');
    render(<ListPage {...categoryList(1, 0, { games: [] })} />);
    expect(screen.getByText('No games here yet')).toBeDefined();
  });

  it('shows the empty state with "Browse all games" when there are no games', () => {
    render(<ListPage {...categoryList(1, 0, { games: [] })} />);
    expect(screen.getByText('Try another category.')).toBeDefined();
    expect(screen.getByRole('link', { name: 'Browse all games' }).getAttribute('href')).toBe(
      '/games',
    );
    expect(screen.queryByRole('link', { name: /Game 1/ })).toBeNull();
  });

  it('draws the ad slot only on a list longer than six games', () => {
    const ad = <div>Ad here</div>;
    const { unmount } = render(
      <ListPage {...categoryList(1, 1, { games: games(AD_SLOT_MIN_GAMES - 1), adSlot: ad })} />,
    );
    expect(screen.queryByText('Ad here')).toBeNull();
    unmount();
    render(<ListPage {...categoryList(1, 1, { games: games(AD_SLOT_MIN_GAMES), adSlot: ad })} />);
    expect(screen.getByText('Ad here')).toBeDefined();
  });

  it('draws the pills and extra blocks it is given', () => {
    render(
      <ListPage {...categoryList(1, 1, { pills: <p>Pills</p> })}>
        <section aria-label="About Racing Games" />
      </ListPage>,
    );
    expect(screen.getByText('Pills')).toBeDefined();
    expect(screen.getByRole('region', { name: 'About Racing Games' })).toBeDefined();
  });
});
