// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CACHE_LIFETIME_SECONDS } from '@/lib/cache-tags';

import { getHomepage } from './homepage.service';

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

describe('getHomepage', () => {
  it('reads the sections under home', async () => {
    const section = { key: 'intro', type: 'SEO_TEXT', title: 'About', bodyHtml: '<p>Hi</p>' };
    const fetchMock = answer({ data: [section] });
    const sections = await getHomepage();
    expect(sections).toHaveLength(1);
    expect(lastCall(fetchMock)).toEqual({
      url: 'http://api.internal:4000/v1/homepage',
      tags: ['home'],
      revalidate: CACHE_LIFETIME_SECONDS.list,
    });
  });

  it('skips and logs a section it cannot read, and keeps the others', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    answer({
      data: [
        { key: 'future', type: 'SPINNING_WHEEL', title: 'Spin' },
        { key: 'intro', type: 'SEO_TEXT', title: 'About', bodyHtml: '<p>Hi</p>' },
        { key: 'broken', type: 'NEW', title: 'New' },
      ],
    });
    const sections = await getHomepage();
    expect(sections.map((section) => section.key)).toEqual(['intro']);
    expect(warn).toHaveBeenCalledTimes(2);
    expect(warn.mock.calls[0]?.[0]).toContain('"type":"SPINNING_WHEEL"');
    warn.mockRestore();
  });
});
