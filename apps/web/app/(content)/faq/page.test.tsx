import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { PublicFaqGroup } from '@zappyo/validation';

import { loadSiteSeo } from '@/features/seo';
import { listFaqGroups } from '@/services/faqs.service';
import { SITE_SEO } from '@/test/fixtures/site-seo';

import FaqPage, { generateMetadata } from './page';

vi.mock('@/features/seo/lib/load-site-seo', () => ({ loadSiteSeo: vi.fn() }));
vi.mock('@/lib/request-nonce', () => ({ requestNonce: () => Promise.resolve('test-nonce') }));
vi.mock('@/services/faqs.service', () => ({ listFaqGroups: vi.fn() }));
vi.mock('@/lib/config', () => ({
  getConfig: () => ({
    allowIndexing: true,
    webOrigin: 'https://zappyo.test',
    mediaOrigin: 'https://assets.zappyo.test',
  }),
}));

const GROUPS: PublicFaqGroup[] = [
  { title: 'Playing', faqs: [{ question: 'Are the games free?', answerHtml: '<p>Yes.</p>' }] },
  { title: 'Accounts', faqs: [{ question: 'Can I sign in?', answerHtml: '<p>Soon.</p>' }] },
];

function jsonLdGraph(container: HTMLElement): unknown[] {
  const parsed: unknown = JSON.parse(
    container.querySelector('script[type="application/ld+json"]')?.textContent ?? '{}',
  );
  return typeof parsed === 'object' &&
    parsed !== null &&
    '@graph' in parsed &&
    Array.isArray(parsed['@graph'])
    ? parsed['@graph']
    : [];
}

describe('the FAQ page', () => {
  it('shows the site FAQ groups, with FAQPage JSON-LD of exactly those questions', async () => {
    vi.mocked(loadSiteSeo).mockResolvedValue(SITE_SEO);
    vi.mocked(listFaqGroups).mockResolvedValue(GROUPS);
    const { container } = render(await FaqPage());
    expect(listFaqGroups).toHaveBeenCalledWith('GLOBAL');
    expect(
      screen.getByRole('heading', { level: 1, name: 'Frequently asked questions' }),
    ).toBeTruthy();
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'Playing',
      'Accounts',
    ]);
    expect(jsonLdGraph(container)).toMatchObject([
      {
        '@type': 'FAQPage',
        mainEntity: [
          { name: 'Are the games free?', acceptedAnswer: { text: '<p>Yes.</p>' } },
          { name: 'Can I sign in?', acceptedAnswer: { text: '<p>Soon.</p>' } },
        ],
      },
      { '@type': 'BreadcrumbList' },
    ]);
  });

  it('shows the empty state and no FAQPage when there is no question', async () => {
    vi.mocked(loadSiteSeo).mockResolvedValue(SITE_SEO);
    vi.mocked(listFaqGroups).mockResolvedValue([]);
    const { container } = render(await FaqPage());
    expect(screen.getByText('No questions yet')).toBeTruthy();
    expect(jsonLdGraph(container)).toMatchObject([{ '@type': 'BreadcrumbList' }]);
  });

  it('leaves out FAQPage when the fixed page turns it off', async () => {
    vi.mocked(loadSiteSeo).mockResolvedValue({
      ...SITE_SEO,
      staticRoutes: {
        faq: {
          title: 'FAQ | Zappyo',
          description: 'Answers.',
          canonicalPath: '/faq',
          isIndexable: true,
          ogTitle: 'FAQ',
          ogDescription: 'Answers.',
          ogImageUrl: null,
          disabledStructuredData: ['FAQPage'],
        },
      },
    });
    vi.mocked(listFaqGroups).mockResolvedValue(GROUPS);
    const { container } = render(await FaqPage());
    expect(jsonLdGraph(container)).toMatchObject([{ '@type': 'BreadcrumbList' }]);
    expect(await generateMetadata()).toMatchObject({
      title: { absolute: 'FAQ | Zappyo' },
      alternates: { canonical: 'https://zappyo.test/faq' },
    });
  });
});
