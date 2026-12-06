// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiContractError, ApiUnavailableError } from './api-errors';
import { fetchTrustedDomains } from './trusted-domains.service';

function settingsBody(trustedExternalDomains: unknown) {
  return {
    data: {
      siteName: 'Zappyo',
      tagline: 'Play.',
      defaultTheme: 'dark',
      branding: { logoUrl: null, iconUrl: null, faviconUrl: null },
      maintenance: { isEnabled: false, message: '', retryAfterSeconds: 600 },
      trustedExternalDomains,
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('fetchTrustedDomains', () => {
  it('reads the list from the given API address, with a time limit and never from a cache', async () => {
    const fetchMock = vi.fn<typeof fetch>(() =>
      Promise.resolve(Response.json(settingsBody(['gamezop.com']))),
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(fetchTrustedDomains('http://api:4000')).resolves.toEqual(['gamezop.com']);

    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('http://api:4000/v1/settings');
    expect(init?.cache).toBe('no-store');
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it('gives up after two seconds', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(Response.json(settingsBody([])))),
    );
    await fetchTrustedDomains('http://api:4000');
    expect(timeout).toHaveBeenCalledWith(2_000);
    timeout.mockRestore();
  });

  it('throws when the API fails or answers something else', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          Response.json(
            { error: { code: 'SERVICE_UNAVAILABLE', message: 'Try later.', requestId: 'req_1' } },
            { status: 503 },
          ),
        ),
      ),
    );
    await expect(fetchTrustedDomains('http://api:4000')).rejects.toBeInstanceOf(
      ApiUnavailableError,
    );

    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(Response.json(settingsBody('all')))),
    );
    await expect(fetchTrustedDomains('http://api:4000')).rejects.toBeInstanceOf(ApiContractError);
  });
});
