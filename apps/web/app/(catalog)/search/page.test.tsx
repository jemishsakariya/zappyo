import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type * as SearchService from '@/services/search.service';
import { searchGames } from '@/services/search.service';
import { gameSummary } from '@/test/fixtures/game-summary';

import SearchPage, { generateMetadata } from './page';

vi.mock('@/features/seo/lib/load-site-seo', () => import('@/test/fixtures/site-seo'));
vi.mock('@/services/search.service', async (importOriginal) => ({
  ...(await importOriginal<typeof SearchService>()),
  searchGames: vi.fn(),
}));
vi.mock('@/lib/config', () => ({ getConfig: () => ({ allowIndexing: true }) }));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
  redirect: (to: string) => {
    throw new Error(`NEXT_REDIRECT ${to}`);
  },
}));

function answer(total: number, totalPages: number): void {
  vi.mocked(searchGames).mockResolvedValue({
    data: total === 0 ? [] : [gameSummary({ slug: 'neon-drift', title: 'Neon Drift' })],
    meta: { page: 1, pageSize: 24, total, totalPages },
  });
}

async function renderPage(search: Record<string, string>): Promise<void> {
  render(await SearchPage({ searchParams: Promise.resolve(search) }));
}

describe('the search page', () => {
  it('searches the trimmed text and shows the count, the box with the text, and page links', async () => {
    answer(30, 2);
    await renderPage({ q: '  neon  ' });
    expect(searchGames).toHaveBeenLastCalledWith('neon', 1);
    expect(screen.getByRole('heading', { level: 1, name: 'Results for “neon”' })).toBeDefined();
    expect(screen.getByText('30 games found.')).toBeDefined();
    expect(screen.getAllByRole('searchbox', { name: 'Search games' }).at(-1)).toHaveProperty(
      'value',
      'neon',
    );
    expect(screen.getByRole('link', { name: 'Page 2' }).getAttribute('href')).toBe(
      '/search?q=neon&page=2',
    );
  });

  it('shows the empty state when nothing matches', async () => {
    answer(0, 0);
    await renderPage({ q: 'zzz' });
    expect(screen.getByRole('heading', { name: 'No games match that search' })).toBeDefined();
  });

  it('sends an empty search home, without asking the API', async () => {
    vi.mocked(searchGames).mockClear();
    await expect(renderPage({ q: '   ' })).rejects.toThrow('NEXT_REDIRECT /');
    await expect(renderPage({})).rejects.toThrow('NEXT_REDIRECT /');
    expect(searchGames).not.toHaveBeenCalled();
  });

  it('is never indexed', async () => {
    const metadata = await generateMetadata({ searchParams: Promise.resolve({ q: 'neon' }) });
    expect(metadata).toMatchObject({
      title: { absolute: 'Results for “neon” | Zappyo' },
      description: 'Free online games matching “neon”, ready to play in your browser.',
      robots: { index: false, follow: true },
    });
    expect(metadata.alternates).toBeUndefined();
  });
});
