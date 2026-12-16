import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { PublicCollectionPage } from '@zappyo/validation';

import { getCollectionPage } from '@/services/collections.service';
import { gameSummary } from '@/test/fixtures/game-summary';

import CollectionPage, { generateMetadata } from './page';

vi.mock('@/features/seo/lib/load-site-seo', () => import('@/test/fixtures/site-seo'));
vi.mock('@/lib/request-nonce', () => ({ requestNonce: () => Promise.resolve('test-nonce') }));
vi.mock('@/services/collections.service', () => ({ getCollectionPage: vi.fn() }));
vi.mock('@/lib/config', () => ({
  getConfig: () => ({
    allowIndexing: true,
    webOrigin: 'http://localhost:3000',
    mediaOrigin: 'http://localhost:8080',
  }),
}));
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

function collection(descriptionHtml: string, totalPages = 1): PublicCollectionPage {
  return {
    data: {
      slug: 'staff-picks',
      title: 'Staff Picks',
      coverUrl: null,
      coverAltText: '',
      isIndexable: true,
      gamesCount: 2,
      publishedAt: '2026-12-01T10:00:00.000Z',
      descriptionHtml,
      games: [
        gameSummary({ slug: 'pocket-golf', title: 'Pocket Golf' }),
        gameSummary({ slug: 'neon-drift', title: 'Neon Drift' }),
      ],
      seo: null,
    },
    meta: { page: 1, pageSize: 24, total: 2, totalPages },
  };
}

const params = Promise.resolve({ slug: 'staff-picks' });

describe('the collection page', () => {
  it('names the collection and counts its games', async () => {
    vi.mocked(getCollectionPage).mockResolvedValue(collection(''));
    expect(await generateMetadata({ params, searchParams: Promise.resolve({}) })).toMatchObject({
      title: { absolute: 'Staff Picks | Zappyo' },
      description: '2 games, picked by our team.',
      robots: { index: true, follow: true },
    });
  });

  it('keeps the admins’ order, has no sort switch, and shows the description', async () => {
    vi.mocked(getCollectionPage).mockResolvedValue(collection('<p>Our favourites.</p>', 2));
    render(await CollectionPage({ params, searchParams: Promise.resolve({ sort: 'new' }) }));
    expect(getCollectionPage).toHaveBeenLastCalledWith('staff-picks', 1);
    const hrefs = screen
      .getAllByRole('link')
      .map((link) => link.getAttribute('href'))
      .filter((href) => href?.startsWith('/games/') === true);
    expect(hrefs).toEqual(['/games/pocket-golf', '/games/neon-drift']);
    expect(screen.queryByRole('navigation', { name: 'Sort games' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Page 2' }).getAttribute('href')).toBe(
      '/collection/staff-picks?page=2',
    );
    expect(screen.getByRole('heading', { level: 2, name: 'About this collection' })).toBeDefined();
  });

  it('describes its breadcrumb as structured data', async () => {
    vi.mocked(getCollectionPage).mockResolvedValue(collection(''));
    const { container } = render(
      await CollectionPage({ params, searchParams: Promise.resolve({}) }),
    );
    const script = container.querySelector('script[type="application/ld+json"]');
    expect(script?.textContent).toContain('"@type":"BreadcrumbList"');
    expect(script?.textContent).toContain(
      '"name":"Staff Picks","item":"https://zappyo.test/collection/staff-picks"',
    );
  });

  it('leaves the description panel out when there is none', async () => {
    vi.mocked(getCollectionPage).mockResolvedValue(collection(''));
    render(await CollectionPage({ params, searchParams: Promise.resolve({}) }));
    expect(screen.queryByRole('heading', { name: 'About this collection' })).toBeNull();
  });

  it('answers 404 for a draft or unknown collection', async () => {
    vi.mocked(getCollectionPage).mockResolvedValue(null);
    await expect(CollectionPage({ params, searchParams: Promise.resolve({}) })).rejects.toThrow(
      'NEXT_NOT_FOUND',
    );
  });
});
