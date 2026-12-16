// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

import { getRobotsRules, getSitemapIndex, getSitemapPage } from '@/services/sitemap.service';
import { ApiUnavailableError } from '@/services/api-errors';

import { GET as robotsTxt } from '../../robots.txt/route';
import { GET as sitemapIndex } from '../../sitemap.xml/route';

import { GET as sitemapFile } from './route';

vi.mock('@/features/seo/lib/load-site-seo', () => import('@/test/fixtures/site-seo'));
vi.mock('@/lib/config', () => ({ getConfig: () => ({ allowIndexing: true }) }));
vi.mock('@/lib/server-log', () => ({ logServerWarning: vi.fn() }));
vi.mock('@/services/sitemap.service', () => ({
  getSitemapIndex: vi.fn(),
  getSitemapPage: vi.fn(),
  getRobotsRules: vi.fn(),
}));

const INDEX = {
  sitemaps: [
    { type: 'games' as const, count: 2, pages: 1, lastModified: '2026-12-10T08:00:00.000Z' },
  ],
};

function open(name: string): Promise<Response> {
  return sitemapFile(new Request(`https://zappyo.test/sitemaps/${name}`), {
    params: Promise.resolve({ name }),
  });
}

describe('the sitemap and robots routes', () => {
  it('serve the index, a listed file and robots.txt as XML and text', async () => {
    vi.mocked(getSitemapIndex).mockResolvedValue(INDEX);
    vi.mocked(getSitemapPage).mockResolvedValue({
      data: [{ path: '/games/a', lastModified: null, imageUrl: null }],
      meta: { page: 1, pageSize: 5000, total: 1, totalPages: 1 },
    });
    vi.mocked(getRobotsRules).mockResolvedValue({ disallow: [], sitemapPath: '/sitemap.xml' });

    const index = await sitemapIndex();
    expect(index.headers.get('content-type')).toBe('application/xml; charset=utf-8');
    expect(await index.text()).toContain('<loc>https://zappyo.test/sitemaps/games.xml</loc>');

    const file = await open('games.xml');
    expect(file.status).toBe(200);
    expect(await file.text()).toContain('<loc>https://zappyo.test/games/a</loc>');
    expect(getSitemapPage).toHaveBeenCalledWith('games', 1);

    const robots = await robotsTxt();
    expect(robots.headers.get('content-type')).toBe('text/plain; charset=utf-8');
    expect(await robots.text()).toContain('Sitemap: https://zappyo.test/sitemap.xml');
  });

  it('answer 404 for a file the index does not list', async () => {
    vi.mocked(getSitemapIndex).mockResolvedValue(INDEX);
    expect((await open('games-2.xml')).status).toBe(404);
    expect((await open('users.xml')).status).toBe(404);
  });

  it('answer 503 with the API’s Retry-After, never cached, when the data cannot be read', async () => {
    const maintenance = new ApiUnavailableError({
      status: 503,
      code: null,
      message: 'Maintenance',
      requestId: null,
      details: null,
      retryAfterSeconds: 120,
    });
    vi.mocked(getSitemapIndex).mockRejectedValue(maintenance);
    vi.mocked(getRobotsRules).mockRejectedValue(new Error('down'));
    for (const response of [await sitemapIndex(), await open('games.xml')]) {
      expect(response.status).toBe(503);
      expect(response.headers.get('retry-after')).toBe('120');
      expect(response.headers.get('cache-control')).toBe('no-store');
    }
    const robots = await robotsTxt();
    expect(robots.status).toBe(503);
    expect(robots.headers.get('retry-after')).toBe('600');
  });
});
