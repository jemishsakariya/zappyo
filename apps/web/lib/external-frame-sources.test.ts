import { describe, expect, it, vi } from 'vitest';

import {
  createCspSettingsSource,
  externalFrameSources,
  NO_CSP_SETTINGS,
  TRUSTED_DOMAINS_MAX_AGE_MS,
  type CspSettings,
} from './external-frame-sources';

/** The policy's settings with these trusted domains and no ad provider. */
function withDomains(...trustedDomains: string[]): CspSettings {
  return { ...NO_CSP_SETTINGS, trustedDomains };
}

describe('externalFrameSources', () => {
  it('allows each trusted domain and its subdomains, over https only', () => {
    expect(externalFrameSources(['gamezop.com', 'games.example.org'])).toEqual([
      'https://gamezop.com',
      'https://*.gamezop.com',
      'https://games.example.org',
      'https://*.games.example.org',
    ]);
    expect(externalFrameSources([])).toEqual([]);
  });

  it('leaves out anything that is not a plain domain, as it goes into a header', () => {
    expect(
      externalFrameSources([
        "gamezop.com; script-src 'unsafe-inline'",
        'https://example.com',
        '*.example.com',
        'Example.com',
        ' example.com',
        '127.0.0.1',
        'example.com/path',
        'ok.example.net',
      ]),
    ).toEqual(['https://ok.example.net', 'https://*.ok.example.net']);
  });
});

describe('createCspSettingsSource', () => {
  it('asks once per period and answers from the cache in between', async () => {
    let time = 0;
    const load = vi.fn(() => Promise.resolve(withDomains('gamezop.com')));
    const source = createCspSettingsSource({ load, now: () => time });
    await expect(source.current()).resolves.toEqual(withDomains('gamezop.com'));
    time = TRUSTED_DOMAINS_MAX_AGE_MS - 1;
    await source.current();
    expect(load).toHaveBeenCalledTimes(1);
    time = TRUSTED_DOMAINS_MAX_AGE_MS;
    await source.current();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('asks again after five minutes', async () => {
    let time = 0;
    const load = vi.fn(() => Promise.resolve(withDomains('gamezop.com')));
    const source = createCspSettingsSource({ load, now: () => time });
    await source.current();
    time = 299_999;
    await source.current();
    expect(load).toHaveBeenCalledTimes(1);
    time = 300_000;
    await source.current();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('keeps an empty list too, so a site with no trusted domains does not ask on every page', async () => {
    const load = vi.fn(() => Promise.resolve(withDomains()));
    const source = createCspSettingsSource({ load, now: () => 0 });
    await source.current();
    await source.current();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('shares one request between pages that ask at the same time', async () => {
    let finish: (settings: CspSettings) => void = () => undefined;
    const load = vi.fn(
      () =>
        new Promise<CspSettings>((resolve) => {
          finish = resolve;
        }),
    );
    const source = createCspSettingsSource({ load, now: () => 0 });
    const first = source.current();
    const second = source.current();
    finish(withDomains('gamezop.com'));
    await expect(Promise.all([first, second])).resolves.toEqual([
      withDomains('gamezop.com'),
      withDomains('gamezop.com'),
    ]);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('keeps the last list when the API cannot be read, until the next period', async () => {
    let time = 0;
    const load = vi
      .fn<() => Promise<CspSettings>>()
      .mockResolvedValueOnce(withDomains('gamezop.com'))
      .mockRejectedValueOnce(new Error('API down'))
      .mockResolvedValueOnce(withDomains('example.org'));
    const source = createCspSettingsSource({ load, maxAgeMs: 100, now: () => time });
    await expect(source.current()).resolves.toEqual(withDomains('gamezop.com'));
    time = 100;
    await expect(source.current()).resolves.toEqual(withDomains('gamezop.com'));
    time = 150;
    await expect(source.current()).resolves.toEqual(withDomains('gamezop.com'));
    expect(load).toHaveBeenCalledTimes(2);
    time = 200;
    await expect(source.current()).resolves.toEqual(withDomains('example.org'));
  });

  it('frames no external site while the API has never answered', async () => {
    const source = createCspSettingsSource({
      load: () => Promise.reject(new Error('API down')),
    });
    await expect(source.current()).resolves.toEqual(NO_CSP_SETTINGS);
  });
});
