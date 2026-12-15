// @vitest-environment node
import { z } from 'zod';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { apiBaseUrl as serverApiBaseUrl } from './api-base-url.server';
import { apiRequest, isBrowser } from './api-client';

/*
 * The server side of the API client. In Next.js the `react-server` condition gives server code
 * api-base-url.server.ts; Vitest does not use that condition, so `#api-base-url` is pointed at it here.
 */

vi.mock('@/lib/config', () => ({
  getConfig: () => ({
    apiInternalUrl: 'http://api.internal:4000',
    apiWebsiteSecret: 'website-secret-for-the-unit-tests-0123',
  }),
}));
vi.mock('#api-base-url', () => import('./api-base-url.server'));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the API base URL', () => {
  it('is the internal API URL on the server', () => {
    expect(serverApiBaseUrl()).toBe('http://api.internal:4000');
  });
});

describe('apiRequest on the server', () => {
  it('uses the internal API URL and the data cache', async () => {
    expect(isBrowser()).toBe(false);
    const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(() =>
      Promise.resolve(Response.json({ data: { siteName: 'Zappyo' } })),
    );
    vi.stubGlobal('fetch', fetchMock);
    await apiRequest('/v1/settings', {
      schema: z.object({ data: z.object({ siteName: z.string() }) }),
      cache: { tags: ['settings'], revalidateSeconds: 3600 },
    });

    expect(fetchMock).toHaveBeenCalledWith(
      'http://api.internal:4000/v1/settings',
      expect.objectContaining({
        cache: 'force-cache',
        next: { tags: ['settings'], revalidate: 3600 },
      }),
    );
    const sent = fetchMock.mock.calls[0]?.[1];
    expect(new Headers(sent?.headers).get('x-website-secret')).toBe(
      'website-secret-for-the-unit-tests-0123',
    );
  });
});
