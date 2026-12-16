import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { PublicTag } from '@zappyo/validation';

import { listGames } from '@/services/games.service';
import { resolveRedirect } from '@/services/redirects.service';
import { getTag } from '@/services/tags.service';
import { gameSummary } from '@/test/fixtures/game-summary';

import TagPage, { generateMetadata } from './page';

vi.mock('@/features/seo/lib/load-site-seo', () => import('@/test/fixtures/site-seo'));
vi.mock('@/lib/request-nonce', () => ({ requestNonce: () => Promise.resolve('test-nonce') }));
vi.mock('@/services/games.service', () => ({ listGames: vi.fn() }));
vi.mock('@/services/tags.service', () => ({ getTag: vi.fn() }));
vi.mock('@/lib/config', () => ({ getConfig: () => ({ allowIndexing: true }) }));
vi.mock('@/services/redirects.service', () => ({
  resolveRedirect: vi.fn(() => Promise.resolve(null)),
}));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
  permanentRedirect: (path: string) => {
    throw new Error(`NEXT_REDIRECT 308 ${path}`);
  },
}));

const CARS: PublicTag = {
  slug: 'cars',
  name: 'Cars',
  description: '',
  isIndexable: true,
  gamesCount: 1,
};
const params = Promise.resolve({ slug: 'cars' });

function answers(tag: PublicTag | null, totalPages = 1): void {
  vi.mocked(getTag).mockResolvedValue(tag === null ? null : { ...tag, seo: null });
  vi.mocked(listGames).mockResolvedValue({
    data: [gameSummary({ slug: 'neon-drift', title: 'Neon Drift' })],
    meta: { page: 1, pageSize: 24, total: 1, totalPages },
  });
}

describe('the tag page', () => {
  it('names the tag and follows its indexing choice', async () => {
    answers({ ...CARS, isIndexable: false });
    expect(await generateMetadata({ params, searchParams: Promise.resolve({}) })).toMatchObject({
      title: { absolute: 'Cars Games | Zappyo' },
      description: 'Free cars games to play in your browser.',
      robots: { index: false, follow: true },
      alternates: { canonical: 'https://zappyo.test/tag/cars' },
    });
  });

  it('describes its breadcrumb as structured data, naming the tag without the “#”', async () => {
    answers(CARS, 3);
    const { container } = render(
      await TagPage({ params, searchParams: Promise.resolve({ page: '2' }) }),
    );
    const script = container.querySelector('script[type="application/ld+json"]');
    expect(script?.getAttribute('nonce')).toBe('test-nonce');
    expect(script?.textContent).toContain(
      '{"@type":"ListItem","position":2,"name":"Cars","item":"https://zappyo.test/tag/cars?page=2"}',
    );
  });

  it('lists the tag’s games in the chosen sort with sort and page links', async () => {
    answers(CARS, 2);
    render(await TagPage({ params, searchParams: Promise.resolve({ sort: 'rated' }) }));
    expect(listGames).toHaveBeenLastCalledWith({
      tag: 'cars',
      sort: 'rated',
      page: 1,
      pageSize: 24,
    });
    expect(screen.getByRole('heading', { level: 1, name: 'Cars Games' })).toBeDefined();
    expect(screen.getByRole('link', { name: 'Newest' }).getAttribute('href')).toBe(
      '/tag/cars?sort=new',
    );
    expect(screen.getByRole('link', { name: 'Page 2' }).getAttribute('href')).toBe(
      '/tag/cars?sort=rated&page=2',
    );
  });

  it('answers 404 for a hidden or unknown tag', async () => {
    answers(null);
    await expect(TagPage({ params, searchParams: Promise.resolve({}) })).rejects.toThrow(
      'NEXT_NOT_FOUND',
    );
  });

  it('sends an old tag address to the new one with a permanent redirect', async () => {
    answers(null);
    vi.mocked(resolveRedirect).mockResolvedValueOnce({ toPath: '/tag/autos', statusCode: 301 });
    await expect(TagPage({ params, searchParams: Promise.resolve({}) })).rejects.toThrow(
      'NEXT_REDIRECT 308 /tag/autos',
    );
    expect(resolveRedirect).toHaveBeenCalledWith('/tag/cars');
  });
});
