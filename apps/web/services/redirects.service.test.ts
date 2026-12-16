// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';

import { resolveRedirect } from './redirects.service';

vi.mock('@/lib/config', () => ({
  getConfig: () => ({ apiInternalUrl: 'http://api.internal:4000' }),
}));
vi.mock('#api-base-url', () => import('./api-base-url.server'));

type FetchCall = [url: string, init: { next?: { tags: string[]; revalidate: number } }];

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

describe('the redirect lookup', () => {
  it('asks for the path and caches the answer under seo', async () => {
    const fetchMock = answer({ data: { toPath: '/games/new', statusCode: 301 } });
    expect(await resolveRedirect('/games/Old')).toEqual({ toPath: '/games/new', statusCode: 301 });
    const [url, init] = fetchMock.mock.calls.at(-1) ?? ['', {}];
    expect(url).toBe('http://api.internal:4000/v1/seo/redirects/resolve?path=%2Fgames%2FOld');
    expect(init.next?.tags).toEqual(['seo']);
  });

  it('answers null when the path has no redirect', async () => {
    answer({ data: null });
    expect(await resolveRedirect('/games/nothing')).toBeNull();
  });

  it('answers null for a path the API refuses as a path', async () => {
    answer(
      { error: { code: 'VALIDATION_FAILED', message: 'Invalid', requestId: 'r1', details: [] } },
      400,
    );
    expect(await resolveRedirect('/games/<x>')).toBeNull();
  });

  it('passes on any other failure', async () => {
    answer({ error: { code: 'INTERNAL_ERROR', message: 'Broken', requestId: 'r2' } }, 500);
    await expect(resolveRedirect('/games/old')).rejects.toThrow();
  });
});
