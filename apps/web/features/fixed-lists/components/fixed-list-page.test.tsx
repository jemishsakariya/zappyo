import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { listGames } from '@/services/games.service';
import { gameSummary } from '@/test/fixtures/game-summary';

import { FixedListPage, fixedListMetadata } from './fixed-list-page';

vi.mock('@/features/seo/lib/load-site-seo', () => import('@/test/fixtures/site-seo'));
vi.mock('@/lib/request-nonce', () => ({ requestNonce: () => Promise.resolve('test-nonce') }));
vi.mock('@/services/games.service', () => ({ listGames: vi.fn() }));
vi.mock('@/lib/config', () => ({ getConfig: () => ({ allowIndexing: true }) }));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));

function answer(totalPages: number): void {
  vi.mocked(listGames).mockResolvedValue({
    data: [gameSummary({ slug: 'neon-drift', title: 'Neon Drift' })],
    meta: { page: 1, pageSize: 24, total: 1, totalPages },
  });
}

describe('FixedListPage', () => {
  it('describes its breadcrumb as structured data', async () => {
    answer(1);
    const { container } = render(await FixedListPage({ list: 'new', searchParams: {} }));
    const script = container.querySelector('script[type="application/ld+json"]');
    expect(script?.getAttribute('nonce')).toBe('test-nonce');
    expect(script?.textContent).toContain(
      '"name":"New Games","item":"https://zappyo.test/new-games"',
    );
  });

  it('asks /trending-games for the trending order, without a sort switch', async () => {
    answer(2);
    render(await FixedListPage({ list: 'trending', searchParams: { sort: 'new' } }));
    expect(listGames).toHaveBeenLastCalledWith({ sort: 'trending', page: 1, pageSize: 24 });
    expect(screen.getByRole('heading', { level: 1, name: 'Trending Games' })).toBeDefined();
    expect(screen.queryByRole('navigation', { name: 'Sort games' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Page 2' }).getAttribute('href')).toBe(
      '/trending-games?page=2',
    );
  });

  it('gives /games the sort switch and keeps the sort in its page links', async () => {
    answer(3);
    render(await FixedListPage({ list: 'all', searchParams: { sort: 'rated', page: '2' } }));
    expect(listGames).toHaveBeenLastCalledWith({ sort: 'rated', page: 2, pageSize: 24 });
    expect(screen.getByRole('link', { name: 'Newest' }).getAttribute('href')).toBe(
      '/games?sort=new',
    );
    expect(screen.getByRole('link', { name: 'Page 3' }).getAttribute('href')).toBe(
      '/games?sort=rated&page=3',
    );
  });

  it('uses each list’s own order for new and popular', async () => {
    answer(1);
    render(await FixedListPage({ list: 'new', searchParams: {} }));
    expect(listGames).toHaveBeenLastCalledWith({ sort: 'new', page: 1, pageSize: 24 });
    render(await FixedListPage({ list: 'popular', searchParams: {} }));
    expect(listGames).toHaveBeenLastCalledWith({ sort: 'popular', page: 1, pageSize: 24 });
  });

  it('answers 404 past the last page', async () => {
    answer(1);
    const page = await FixedListPage({ list: 'new', searchParams: { page: '2' } });
    expect(() => render(page)).toThrow('NEXT_NOT_FOUND');
  });

  it('names the list in the metadata and lets it be indexed', async () => {
    expect(await fixedListMetadata('popular', Promise.resolve({}))).toMatchObject({
      title: { absolute: 'Popular Games | Zappyo' },
      description: 'The games people are playing most right now.',
      robots: { index: true, follow: true },
      alternates: { canonical: 'https://zappyo.test/popular-games' },
    });
  });

  it('gives page 2 the page suffix and its own canonical, never the sort', async () => {
    const metadata = await fixedListMetadata('all', Promise.resolve({ page: '2', sort: 'new' }));
    expect(metadata).toMatchObject({
      title: { absolute: 'All Games | Zappyo — Page 2' },
      description: 'Every game on the site, ready to play in your browser. — Page 2',
      alternates: { canonical: 'https://zappyo.test/games?page=2' },
    });
  });
});
