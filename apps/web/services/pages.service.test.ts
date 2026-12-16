// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';

import { getPage, getPagePreview } from './pages.service';

vi.mock('@/lib/config', () => ({
  getConfig: () => ({ apiInternalUrl: 'http://api.internal:4000' }),
}));
vi.mock('#api-base-url', () => import('./api-base-url.server'));

type FetchCall = [url: string, init: { cache?: string; next?: { tags: string[] } }];

const SEO = {
  title: 'About us | Zappyo',
  description: 'Who we are.',
  canonicalPath: '/about-us',
  isIndexable: true,
  ogTitle: 'About us',
  ogDescription: 'Who makes Zappyo.',
  ogImageUrl: null,
  disabledStructuredData: [],
};
const PAGE = {
  slug: 'about-us',
  title: 'About us',
  contentHtml: '<p>Hi</p>',
  templateKey: 'default',
  isIndexable: true,
  publishedAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-02T00:00:00.000Z',
  seo: SEO,
};
const PAGE_ID = '01900000-0000-7000-8000-000000000001';

function answer(body: unknown, status = 200) {
  const fetchMock = vi.fn<(...args: FetchCall) => Promise<Response>>(() =>
    Promise.resolve(Response.json(body, { status })),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function apiError(code: string): { error: { code: string; message: string; requestId: string } } {
  return { error: { code, message: 'No', requestId: 'r1' } };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('a CMS page', () => {
  it('is read by slug and cached under its own tag and seo', async () => {
    const fetchMock = answer({ data: PAGE });
    expect(await getPage('about-us')).toEqual(PAGE);
    const [url, init] = fetchMock.mock.calls.at(-1) ?? ['', {}];
    expect(url).toBe('http://api.internal:4000/v1/pages/about-us');
    expect(init.next?.tags).toEqual(['page:about-us', 'seo']);
  });

  it('is null for an unknown page and for a path that is not a slug', async () => {
    const fetchMock = answer(apiError('NOT_FOUND'), 404);
    expect(await getPage('gone')).toBeNull();
    expect(await getPage('About-Us')).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('a page preview', () => {
  it('reads the page with the token, never from the cache', async () => {
    const fetchMock = answer({ data: { ...PAGE, status: 'DRAFT', publishedAt: null } });
    expect(await getPagePreview(PAGE_ID, 'tok')).toMatchObject({
      kind: 'item',
      item: { status: 'DRAFT' },
    });
    const [url, init] = fetchMock.mock.calls.at(-1) ?? ['', {}];
    expect(url).toBe(`http://api.internal:4000/v1/preview/pages/${PAGE_ID}?token=tok`);
    expect(init.cache).toBe('no-store');
    expect(init.next).toBeUndefined();
  });

  it('is an expired link when the token is refused, malformed or missing', async () => {
    answer(apiError('FORBIDDEN'), 403);
    expect(await getPagePreview(PAGE_ID, 'old')).toEqual({ kind: 'expired' });
    answer({ ...apiError('VALIDATION_FAILED'), details: [] }, 400);
    expect(await getPagePreview(PAGE_ID, 'x')).toEqual({ kind: 'expired' });
    expect(await getPagePreview(PAGE_ID, '')).toEqual({ kind: 'expired' });
  });

  it('is not found for a deleted page or an id that is not one', async () => {
    const fetchMock = answer(apiError('NOT_FOUND'), 404);
    expect(await getPagePreview(PAGE_ID, 'tok')).toEqual({ kind: 'not-found' });
    expect(await getPagePreview('not-an-id', 'tok')).toEqual({ kind: 'not-found' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
