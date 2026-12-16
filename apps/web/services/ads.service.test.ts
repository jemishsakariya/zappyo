// @vitest-environment node
import { ADS_OFF_CONFIG } from '@zappyo/validation';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { getAdsConfig, getAdsTxt } from './ads.service';
import { ApiContractError } from './api-errors';

vi.mock('@/lib/config', () => ({
  getConfig: () => ({ apiInternalUrl: 'http://api.internal:4000' }),
}));
vi.mock('#api-base-url', () => import('./api-base-url.server'));

type FetchCall = [url: string, init: { next?: { tags: string[] }; headers?: Headers }];

function stubFetch(answer: () => Response) {
  const fetchMock = vi.fn<(...args: FetchCall) => Promise<Response>>(() =>
    Promise.resolve(answer()),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('getAdsConfig', () => {
  it('reads the site’s ad configuration under the ads tag', async () => {
    const fetchMock = stubFetch(() => Response.json({ data: ADS_OFF_CONFIG }));
    expect(await getAdsConfig()).toEqual(ADS_OFF_CONFIG);
    const [url, init] = fetchMock.mock.calls.at(-1) ?? ['', {}];
    expect(url).toBe('http://api.internal:4000/v1/ads/config');
    expect(init.next?.tags).toEqual(['ads']);
  });

  it('refuses an answer that breaks the contract', async () => {
    stubFetch(() => Response.json({ data: { isEnabled: 'yes' } }));
    await expect(getAdsConfig()).rejects.toBeInstanceOf(ApiContractError);
  });
});

describe('getAdsTxt', () => {
  it('reads the saved text as it is, under the ads tag', async () => {
    const text = 'google.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0\n';
    const fetchMock = stubFetch(
      () => new Response(text, { headers: { 'content-type': 'text/plain; charset=utf-8' } }),
    );
    expect(await getAdsTxt()).toBe(text);
    const [url, init] = fetchMock.mock.calls.at(-1) ?? ['', {}];
    expect(url).toBe('http://api.internal:4000/v1/ads/ads-txt');
    expect(init.next?.tags).toEqual(['ads']);
    expect(init.headers?.get('accept')).toBe('text/plain');
  });

  it('answers null while none is saved', async () => {
    stubFetch(() =>
      Response.json({ error: { code: 'NOT_FOUND', message: 'No ads.txt.' } }, { status: 404 }),
    );
    expect(await getAdsTxt()).toBeNull();
  });

  it('lets any other failure through', async () => {
    stubFetch(() =>
      Response.json({ error: { code: 'MAINTENANCE_MODE', message: 'Later.' } }, { status: 503 }),
    );
    await expect(getAdsTxt()).rejects.toThrow();
  });
});
