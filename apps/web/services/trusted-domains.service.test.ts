// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiContractError, ApiUnavailableError } from './api-errors';
import { fetchCspSettings } from './trusted-domains.service';

function settingsBody(
  trustedExternalDomains: unknown,
  adSources?: unknown,
  googleAnalyticsMeasurementId?: string,
) {
  return {
    data: {
      siteName: 'Zappyo',
      tagline: 'Play.',
      defaultTheme: 'dark',
      branding: { logoUrl: null, iconUrl: null, faviconUrl: null },
      maintenance: { isEnabled: false, message: '', retryAfterSeconds: 600 },
      trustedExternalDomains,
      ...(adSources === undefined ? {} : { adSources }),
      ...(googleAnalyticsMeasurementId === undefined ? {} : { googleAnalyticsMeasurementId }),
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('fetchCspSettings', () => {
  it('reads the settings from the given API address, with a time limit and never from a cache', async () => {
    const fetchMock = vi.fn<typeof fetch>(() =>
      Promise.resolve(
        Response.json(
          settingsBody(
            ['gamezop.com'],
            { providers: ['adsense_display'], consentTool: 'STUB' },
            'G-AB12CD34EF',
          ),
        ),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(fetchCspSettings('http://api:4000')).resolves.toEqual({
      trustedDomains: ['gamezop.com'],
      adSources: { providers: ['adsense_display'], consentTool: 'STUB' },
      googleAnalyticsMeasurementId: 'G-AB12CD34EF',
    });

    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('http://api:4000/v1/settings');
    expect(init?.cache).toBe('no-store');
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it('reads no ad source from an API that does not send them yet', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(Response.json(settingsBody([])))),
    );
    await expect(fetchCspSettings('http://api:4000')).resolves.toEqual({
      trustedDomains: [],
      adSources: { providers: [], consentTool: 'NONE' },
      googleAnalyticsMeasurementId: null,
    });
  });

  it('gives up after two seconds', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(Response.json(settingsBody([])))),
    );
    await fetchCspSettings('http://api:4000');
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
    await expect(fetchCspSettings('http://api:4000')).rejects.toBeInstanceOf(ApiUnavailableError);

    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(Response.json(settingsBody('all')))),
    );
    await expect(fetchCspSettings('http://api:4000')).rejects.toBeInstanceOf(ApiContractError);
  });
});
