// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';

import { getTag, listTags } from './tags.service';

vi.mock('@/lib/config', () => ({
  getConfig: () => ({ apiInternalUrl: 'http://api.internal:4000' }),
}));
vi.mock('#api-base-url', () => import('./api-base-url.server'));

const META = { page: 1, pageSize: 24, total: 0, totalPages: 0 };
const TAG = { slug: 'cars', name: 'Cars', description: '', isIndexable: true, gamesCount: 2 };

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

describe('tags', () => {
  it("lists a category's tags under tags and the category", async () => {
    const fetchMock = answer({ data: [TAG], meta: META });
    expect((await listTags({ category: 'racing', pageSize: 12 })).data).toEqual([TAG]);
    expect(lastCall(fetchMock)).toMatchObject({
      url: 'http://api.internal:4000/v1/tags?pageSize=12&category=racing',
      tags: ['tags', 'category:racing'],
    });
  });

  it('reads one tag under its tag and seo, with its SEO values (null in an older answer)', async () => {
    const fetchMock = answer({ data: TAG });
    expect(await getTag('cars')).toEqual({ ...TAG, seo: null });
    expect(lastCall(fetchMock)).toMatchObject({ tags: ['tag:cars', 'seo'] });
  });
});
