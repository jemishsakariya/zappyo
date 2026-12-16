// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiUnavailableError } from './api-errors';
import { getNavigation } from './navigation.service';

vi.mock('@/lib/config', () => ({
  getConfig: () => ({ apiInternalUrl: 'http://api.internal:4000' }),
}));
vi.mock('#api-base-url', () => import('./api-base-url.server'));

type FetchCall = [url: string, init: { next?: { tags: string[]; revalidate: number } }];

const LINK = { label: 'Home', href: '/', icon: 'home', opensNewTab: false };

function answer(body: unknown, status = 200) {
  const fetchMock = vi.fn<(...args: FetchCall) => Promise<Response>>(() =>
    Promise.resolve(Response.json(body, { status })),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('getNavigation', () => {
  it('reads the menus and caches them under the navigation tag for an hour', async () => {
    const menus = {
      header: [],
      main: [LINK],
      footer: [{ title: 'Games', links: [{ ...LINK, label: 'All games', href: '/games' }] }],
      social: [],
    };
    const fetchMock = answer({ data: menus });
    expect(await getNavigation()).toEqual(menus);
    const [url, init] = fetchMock.mock.calls.at(-1) ?? ['', {}];
    expect(url).toBe('http://api.internal:4000/v1/navigation');
    expect(init.next).toEqual({ tags: ['navigation'], revalidate: 3600 });
  });

  it('keeps a link whose icon the website does not know yet, instead of failing the answer', async () => {
    answer({
      data: { header: [], main: [{ ...LINK, icon: 'rocket' }], footer: [], social: [] },
    });
    expect((await getNavigation()).main).toEqual([{ ...LINK, icon: 'rocket' }]);
  });

  it('passes on an API failure as a typed error', async () => {
    answer({ error: { code: 'MAINTENANCE_MODE', message: 'Later.', requestId: 'r1' } }, 503);
    await expect(getNavigation()).rejects.toBeInstanceOf(ApiUnavailableError);
  });
});
