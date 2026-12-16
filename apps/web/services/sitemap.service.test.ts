// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';

import { getRobotsRules, getSitemapIndex, getSitemapPage } from './sitemap.service';

vi.mock('@/lib/config', () => ({
  getConfig: () => ({ apiInternalUrl: 'http://api.internal:4000' }),
}));
vi.mock('#api-base-url', () => import('./api-base-url.server'));

type FetchCall = [url: string, init: { next?: { tags: string[]; revalidate: number } }];

function answer(body: unknown) {
  const fetchMock = vi.fn<(...args: FetchCall) => Promise<Response>>(() =>
    Promise.resolve(Response.json(body)),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function lastCall(fetchMock: ReturnType<typeof answer>): { url: string; tags: string[] } {
  const [url, init] = fetchMock.mock.calls.at(-1) ?? ['', {}];
  return { url, tags: init.next?.tags ?? [] };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the sitemap data', () => {
  it('reads the index under every listed type’s tag and seo', async () => {
    const fetchMock = answer({ data: { sitemaps: [] } });
    await getSitemapIndex();
    const { url, tags } = lastCall(fetchMock);
    expect(url).toBe('http://api.internal:4000/v1/seo/sitemap');
    expect(tags.toSorted()).toEqual(
      ['blog', 'categories', 'collections', 'games', 'pages', 'seo', 'tags'].toSorted(),
    );
  });

  it('reads one file’s page under its own list tag and seo', async () => {
    const fetchMock = answer({
      data: [{ path: '/games/a', lastModified: null, imageUrl: null }],
      meta: { page: 2, pageSize: 5000, total: 5001, totalPages: 2 },
    });
    expect((await getSitemapPage('games', 2)).data).toHaveLength(1);
    expect(lastCall(fetchMock)).toEqual({
      url: 'http://api.internal:4000/v1/seo/sitemap/games?page=2',
      tags: ['games', 'seo'],
    });
  });

  it('reads the robots rules under seo', async () => {
    const fetchMock = answer({ data: { disallow: ['/favorites'], sitemapPath: '/sitemap.xml' } });
    expect(await getRobotsRules()).toEqual({
      disallow: ['/favorites'],
      sitemapPath: '/sitemap.xml',
    });
    expect(lastCall(fetchMock)).toEqual({
      url: 'http://api.internal:4000/v1/seo/robots',
      tags: ['seo'],
    });
  });
});
