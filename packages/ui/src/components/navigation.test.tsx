import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { LinkProps } from '../lib/link.js';
import { Breadcrumb } from './breadcrumb.js';
import { Pagination } from './pagination.js';
import { SortSwitch } from './sort-switch.js';

describe('Pagination', () => {
  const hrefForPage = (page: number): string => (page === 1 ? '/games' : `/games?page=${page}`);

  it('renders real links with the given hrefs and marks the current page', () => {
    render(<Pagination currentPage={3} totalPages={5} hrefForPage={hrefForPage} />);
    const nav = screen.getByRole('navigation', { name: 'Pagination' });
    const links = within(nav).getAllByRole('link');

    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/games?page=2',
      '/games',
      '/games?page=2',
      '/games?page=3',
      '/games?page=4',
      '/games?page=5',
      '/games?page=4',
    ]);
    const current = within(nav).getByRole('link', { current: 'page' });
    expect(current.textContent).toBe('3');
    expect(within(nav).getByRole('link', { name: '← Previous' }).getAttribute('rel')).toBe('prev');
    expect(within(nav).getByRole('link', { name: 'Next →' }).getAttribute('rel')).toBe('next');
  });

  it('has no Previous on the first page and no Next on the last', () => {
    const { rerender } = render(
      <Pagination currentPage={1} totalPages={3} hrefForPage={hrefForPage} />,
    );
    expect(screen.queryByRole('link', { name: '← Previous' })).toBeNull();
    rerender(<Pagination currentPage={3} totalPages={3} hrefForPage={hrefForPage} />);
    expect(screen.queryByRole('link', { name: 'Next →' })).toBeNull();
  });

  it('can be given its own name', () => {
    render(
      <Pagination
        currentPage={1}
        totalPages={2}
        hrefForPage={hrefForPage}
        label="Search results pages"
      />,
    );
    expect(screen.getByRole('navigation', { name: 'Search results pages' })).toBeDefined();
  });

  it('draws nothing for a single page', () => {
    const { container } = render(
      <Pagination currentPage={1} totalPages={1} hrefForPage={hrefForPage} />,
    );
    expect(container.innerHTML).toBe('');
  });

  it('draws its links with the given link component', () => {
    function TestLink({ children, ...props }: LinkProps): React.JSX.Element {
      return (
        <a data-test-link="" {...props}>
          {children}
        </a>
      );
    }
    render(
      <Pagination
        currentPage={1}
        totalPages={2}
        hrefForPage={hrefForPage}
        linkComponent={TestLink}
      />,
    );
    for (const link of screen.getAllByRole('link')) {
      expect(link.hasAttribute('data-test-link')).toBe(true);
    }
  });
});

describe('SortSwitch', () => {
  it('renders one real link per option and marks the current one', () => {
    render(
      <SortSwitch
        currentValue="newest"
        options={[
          { value: 'popular', label: 'Popular', href: '/games' },
          { value: 'newest', label: 'Newest', href: '/games?sort=newest' },
          { value: 'rating', label: 'Top rated', href: '/games?sort=rating' },
        ]}
      />,
    );
    const nav = screen.getByRole('navigation', { name: 'Sort games' });
    const links = within(nav).getAllByRole('link');
    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Popular', '/games'],
      ['Newest', '/games?sort=newest'],
      ['Top rated', '/games?sort=rating'],
    ]);
    expect(within(nav).getByRole('link', { current: true }).textContent).toBe('Newest');
    expect(links.filter((link) => link.hasAttribute('aria-current'))).toHaveLength(1);
  });
});

describe('Breadcrumb', () => {
  it('links every item but the last, which is the current page', () => {
    render(
      <Breadcrumb
        items={[
          { label: 'Home', href: '/' },
          { label: 'Puzzle', href: '/category/puzzle' },
          { label: 'Block Drop' },
        ]}
      />,
    );
    const nav = screen.getByRole('navigation', { name: 'Breadcrumb' });
    expect(within(nav).getByRole('list').tagName).toBe('OL');
    expect(
      within(nav)
        .getAllByRole('link')
        .map((link) => link.getAttribute('href')),
    ).toEqual(['/', '/category/puzzle']);
    const current = within(nav).getByText('Block Drop');
    expect(current.getAttribute('aria-current')).toBe('page');
  });
});
