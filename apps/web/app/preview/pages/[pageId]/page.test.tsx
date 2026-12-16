import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { getPagePreview } from '@/services/pages.service';

import PagePreviewRoute, { generateMetadata } from './page';

vi.mock('@/features/seo/lib/load-site-seo', () => import('@/test/fixtures/site-seo'));
vi.mock('@/services/pages.service', () => ({ getPagePreview: vi.fn() }));
vi.mock('@/lib/config', () => ({
  getConfig: () => ({
    allowIndexing: true,
    webOrigin: 'https://zappyo.test',
    mediaOrigin: 'https://assets.zappyo.test',
  }),
}));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));

const PAGE_ID = '01900000-0000-7000-8000-000000000001';

function props(token?: string) {
  return {
    params: Promise.resolve({ pageId: PAGE_ID }),
    searchParams: Promise.resolve(token === undefined ? {} : { token }),
  };
}

describe('the page preview route', () => {
  it('draws the page under a Preview banner that names its status', async () => {
    vi.mocked(getPagePreview).mockResolvedValue({
      kind: 'item',
      item: {
        slug: 'terms',
        title: 'Terms of use',
        contentHtml: '<p>Draft terms.</p>',
        templateKey: 'default',
        isIndexable: true,
        status: 'DRAFT',
        publishedAt: null,
        updatedAt: '2026-12-02T00:00:00.000Z',
        seo: {
          title: 'Terms of use | Zappyo',
          description: '',
          canonicalPath: '/terms',
          isIndexable: true,
          ogTitle: 'Terms of use',
          ogDescription: 'Who makes Zappyo.',
          ogImageUrl: null,
          disabledStructuredData: [],
        },
      },
    });
    render(await PagePreviewRoute(props('tok')));
    expect(getPagePreview).toHaveBeenCalledWith(PAGE_ID, 'tok');
    expect(screen.getByText('Preview: this page is a draft. Visitors cannot see it.')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1, name: 'Terms of use' })).toBeTruthy();
    expect(screen.getByText('Draft terms.')).toBeTruthy();
  });

  it('shows the expired-link page when the token is refused or missing', async () => {
    vi.mocked(getPagePreview).mockResolvedValue({ kind: 'expired' });
    render(await PagePreviewRoute(props()));
    expect(getPagePreview).toHaveBeenLastCalledWith(PAGE_ID, '');
    expect(
      screen.getByRole('heading', { level: 1, name: 'This preview link has expired' }),
    ).toBeTruthy();
  });

  it('answers 404 for a deleted page', async () => {
    vi.mocked(getPagePreview).mockResolvedValue({ kind: 'not-found' });
    await expect(PagePreviewRoute(props('tok'))).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('is never indexed or followed and has no canonical', async () => {
    const metadata = await generateMetadata();
    expect(metadata.robots).toMatchObject({ index: false, follow: false });
    expect(metadata.alternates?.canonical).toBeUndefined();
  });
});
