import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { blogCategory, blogPostListItem } from '@/test/fixtures/blog-post';

import { BlogListPage, type BlogListPageProps } from './blog-list-page';

vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));

function props(overrides: Partial<BlogListPageProps> = {}): BlogListPageProps {
  return {
    breadcrumb: [{ label: 'Home', href: '/' }, { label: 'Blog' }],
    title: 'Blog',
    description: 'News.',
    categories: [blogCategory(), blogCategory({ slug: 'news', name: 'News' })],
    currentCategory: null,
    posts: [blogPostListItem(), blogPostListItem({ slug: 'second', title: 'Second post' })],
    pagination: {
      currentPage: 1,
      totalPages: 2,
      hrefForPage: (page) => `/blog?page=${String(page)}`,
    },
    ...overrides,
  };
}

describe('BlogListPage', () => {
  it('lists the post cards with their date and reading time, and links the next page', () => {
    render(<BlogListPage {...props()} />);
    const cards = screen.getAllByRole('article');
    expect(cards).toHaveLength(2);
    const [first] = cards;
    if (first === undefined) {
      throw new Error('no card');
    }
    expect(within(first).getByRole('link').getAttribute('href')).toBe('/blog/speedrun-tips');
    expect(cards[0]?.textContent).toContain('4 min read');
    expect(cards[0]?.querySelector('time')?.getAttribute('dateTime')).toBe(
      '2026-12-01T09:00:00.000Z',
    );
    expect(screen.getByRole('link', { name: /next/i }).getAttribute('href')).toBe('/blog?page=2');
  });

  it('links each category and marks the current one', () => {
    render(<BlogListPage {...props({ currentCategory: 'news' })} />);
    const nav = screen.getByRole('navigation', { name: 'Blog categories' });
    expect(within(nav).getByRole('link', { name: 'All posts' }).getAttribute('href')).toBe('/blog');
    expect(within(nav).getByRole('link', { name: 'Guides' }).getAttribute('href')).toBe(
      '/blog/category/guides',
    );
    expect(within(nav).getByText('News').getAttribute('aria-current')).toBe('page');
  });

  it('shows the empty state for no posts, and a 404 for a page past the last', () => {
    render(
      <BlogListPage
        {...props({
          posts: [],
          pagination: { currentPage: 1, totalPages: 0, hrefForPage: String },
        })}
      />,
    );
    expect(screen.getByText('No posts yet')).toBeTruthy();
    expect(() =>
      BlogListPage(props({ pagination: { currentPage: 3, totalPages: 2, hrefForPage: String } })),
    ).toThrow('NEXT_NOT_FOUND');
  });
});
