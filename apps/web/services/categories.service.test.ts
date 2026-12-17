// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CACHE_LIFETIME_SECONDS } from '@/lib/cache-tags';

import { getCategory, listCategories } from './categories.service';

vi.mock('@/lib/config', () => ({
  getConfig: () => ({ apiInternalUrl: 'http://api.internal:4000' }),
}));
vi.mock('#api-base-url', () => import('./api-base-url.server'));

const CATEGORY = {
  slug: 'racing',
  name: 'Racing',
  parentSlug: null,
  depth: 1,
  colorHue: 20,
  iconUrl: null,
  isFeatured: true,
  isIndexable: true,
  gamesCount: 3,
};

type FetchCall = [url: string, init: { next?: { tags: string[]; revalidate: number } }];

function answer(body: unknown) {
  const fetchMock = vi.fn<(...args: FetchCall) => Promise<Response>>(() =>
    Promise.resolve(Response.json(body)),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function lastCall(fetchMock: ReturnType<typeof answer>): {
  url: string;
  tags: string[];
  revalidate: number;
} {
  const [url, init] = fetchMock.mock.calls.at(-1) ?? ['', {}];
  return { url, tags: init.next?.tags ?? [], revalidate: init.next?.revalidate ?? 0 };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('categories', () => {
  it('lists the tree under categories, and one category under its own tag for a day', async () => {
    const fetchMock = answer({ data: [CATEGORY] });
    expect(await listCategories()).toEqual([CATEGORY]);
    expect(lastCall(fetchMock)).toEqual({
      url: 'http://api.internal:4000/v1/categories',
      tags: ['categories'],
      revalidate: CACHE_LIFETIME_SECONDS.list,
    });

    const one = {
      ...CATEGORY,
      id: '0190f0f0-0000-7000-8000-0000000000bb',
      descriptionHtml: '<p>Fast.</p>',
      bannerUrl: null,
      ancestors: [],
      seo: null,
      faqs: [],
    };
    const itemFetch = answer({ data: one });
    expect(await getCategory('racing')).toEqual(one);
    expect(lastCall(itemFetch).tags).toEqual(['category:racing', 'seo']);
  });

  it('gives null for a hidden category without failing', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          Response.json(
            { error: { code: 'NOT_FOUND', message: 'No.', requestId: 'r' } },
            { status: 404 },
          ),
        ),
      ),
    );
    expect(await getCategory('hidden')).toBeNull();
  });
});
