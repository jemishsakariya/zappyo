import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { PublicCategory } from '@zappyo/validation';

import { getCategory } from '@/services/categories.service';
import { listGames } from '@/services/games.service';
import { listTags } from '@/services/tags.service';
import { gameSummary } from '@/test/fixtures/game-summary';

import CategoryPage, { generateMetadata } from './page';

vi.mock('@/features/seo/lib/load-site-seo', () => import('@/test/fixtures/site-seo'));
vi.mock('@/lib/request-nonce', () => ({ requestNonce: () => Promise.resolve('test-nonce') }));
vi.mock('@/services/categories.service', () => ({ getCategory: vi.fn() }));
vi.mock('@/services/games.service', () => ({ listGames: vi.fn() }));
vi.mock('@/services/tags.service', () => ({ listTags: vi.fn() }));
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
  usePathname: () => '/category/racing',
}));

const RACING: PublicCategory = {
  id: '0190f0f0-0000-7000-8000-0000000000bb',
  slug: 'racing',
  name: 'Racing',
  parentSlug: null,
  depth: 1,
  colorHue: 60,
  iconUrl: null,
  isFeatured: true,
  isIndexable: true,
  gamesCount: 1,
  descriptionHtml: '<p>Fast cars and tight corners.</p>',
  bannerUrl: null,
  ancestors: [],
  seo: null,
  faqs: [],
};

const params = Promise.resolve({ slug: 'racing' });

function answers(category: PublicCategory | null, totalPages = 1): void {
  vi.mocked(getCategory).mockResolvedValue(category);
  vi.mocked(listGames).mockResolvedValue({
    data: [gameSummary({ slug: 'neon-drift', title: 'Neon Drift' })],
    meta: { page: 1, pageSize: 24, total: 1, totalPages },
  });
  vi.mocked(listTags).mockResolvedValue({
    data: [{ slug: 'cars', name: 'Cars', description: '', isIndexable: true, gamesCount: 1 }],
    meta: { page: 1, pageSize: 8, total: 1, totalPages: 1 },
  });
}

async function renderPage(
  search: Record<string, string> = {},
): Promise<{ container: HTMLElement }> {
  return render(await CategoryPage({ params, searchParams: Promise.resolve(search) }));
}

describe('the category page', () => {
  it('describes its breadcrumb as structured data', async () => {
    answers(RACING);
    await renderPage({ page: '1' });
    const script = document.querySelector('script[type="application/ld+json"]');
    expect(script?.getAttribute('nonce')).toBe('test-nonce');
    expect(JSON.parse(script?.textContent ?? '')).toEqual({
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://zappyo.test/' },
            {
              '@type': 'ListItem',
              position: 2,
              name: 'Racing',
              item: 'https://zappyo.test/category/racing',
            },
          ],
        },
      ],
    });
  });

  it('leaves the breadcrumb’s structured data out when an admin turned it off', async () => {
    answers({
      ...RACING,
      seo: {
        title: 'Racing Games | Zappyo',
        description: 'Play racing games.',
        canonicalPath: '/category/racing',
        isIndexable: true,
        ogTitle: 'Racing Games',
        ogDescription: 'Play racing games.',
        ogImageUrl: null,
        disabledStructuredData: ['BreadcrumbList'],
      },
    });
    await renderPage();
    expect(document.querySelector('script[type="application/ld+json"]')).toBeNull();
  });

  it('names the category and follows its indexing choice', async () => {
    answers({ ...RACING, isIndexable: false });
    expect(await generateMetadata({ params, searchParams: Promise.resolve({}) })).toMatchObject({
      title: { absolute: 'Racing Games | Zappyo' },
      description: 'Play free racing games online in your browser.',
      robots: { index: false, follow: true },
    });
  });

  it('keeps the canonical on the category’s own address: no sort or other parameters, page 2 its own', async () => {
    answers(RACING);
    const sorted = await generateMetadata({
      params,
      searchParams: Promise.resolve({ sort: 'new', utm_source: 'mail' }),
    });
    expect(sorted.alternates).toEqual({ canonical: 'https://zappyo.test/category/racing' });
    const second = await generateMetadata({
      params,
      searchParams: Promise.resolve({ sort: 'new', page: '2' }),
    });
    expect(second.alternates).toEqual({ canonical: 'https://zappyo.test/category/racing?page=2' });
  });

  it('reads the chosen sort and page of the category, with its tags', async () => {
    answers(RACING, 3);
    await renderPage({ sort: 'new', page: '2' });
    expect(listGames).toHaveBeenLastCalledWith({
      category: 'racing',
      sort: 'new',
      page: 2,
      pageSize: 24,
    });
    expect(listTags).toHaveBeenLastCalledWith({ category: 'racing', pageSize: 8 });
    expect(screen.getByRole('heading', { level: 1, name: 'Racing Games' })).toBeDefined();
    expect(screen.getByRole('link', { name: /Neon Drift/ }).getAttribute('href')).toBe(
      '/games/neon-drift',
    );
    expect(screen.getByRole('list', { name: 'Tags in Racing Games' })).toBeDefined();
    expect(screen.getByRole('link', { name: 'Page 3' }).getAttribute('href')).toBe(
      '/category/racing?sort=new&page=3',
    );
  });

  it('shows the About panel only when the category has a description', async () => {
    answers(RACING);
    await renderPage();
    expect(screen.getByRole('heading', { level: 2, name: 'About Racing Games' })).toBeDefined();
    expect(screen.getByText('Fast cars and tight corners.')).toBeDefined();
  });

  it('leaves the About panel out without a description', async () => {
    answers({ ...RACING, descriptionHtml: '<p> </p>' });
    await renderPage();
    expect(screen.queryByRole('heading', { name: 'About Racing Games' })).toBeNull();
  });

  it('shows the category’s FAQ beside the About text, with FAQPage JSON-LD of the same questions', async () => {
    answers({
      ...RACING,
      faqs: [
        {
          title: 'Racing help',
          faqs: [{ question: 'Which is fastest?', answerHtml: '<p>Turbo.</p>' }],
        },
      ],
    });
    const { container } = await renderPage();
    expect(screen.getByRole('heading', { level: 2, name: 'FAQ' })).toBeDefined();
    expect(screen.getByText('Which is fastest?')).toBeDefined();
    const jsonLd = container.querySelector('script[type="application/ld+json"]')?.textContent ?? '';
    expect(jsonLd).toContain('"FAQPage"');
    expect(jsonLd).toContain('"name":"Which is fastest?"');
  });

  it('shows the FAQ alone for a category with no description', async () => {
    answers({
      ...RACING,
      descriptionHtml: '',
      faqs: [{ title: 'Help', faqs: [{ question: 'Free?', answerHtml: '<p>Yes.</p>' }] }],
    });
    await renderPage();
    expect(screen.queryByRole('heading', { name: 'About Racing Games' })).toBeNull();
    expect(screen.getByRole('heading', { level: 2, name: 'FAQ' })).toBeDefined();
  });

  it('answers 404 for a hidden or unknown category, and past the last page', async () => {
    answers(null);
    await expect(renderPage()).rejects.toThrow('NEXT_NOT_FOUND');
    answers(RACING, 1);
    await expect(renderPage({ page: '2' })).rejects.toThrow('NEXT_NOT_FOUND');
  });
});
