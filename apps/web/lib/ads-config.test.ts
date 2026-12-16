// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

import { ADS_OFF_CONFIG } from '@zappyo/validation';

import { logServerWarning } from '@/lib/server-log';
import { getAdsConfig } from '@/services/ads.service';
import { testModeAdsConfig } from '@/test/fixtures/ads-config';

import type * as AdsConfigModuleType from './ads-config';

type AdsConfigModule = typeof AdsConfigModuleType;

vi.mock('@/lib/server-log', () => ({ logServerWarning: vi.fn() }));
vi.mock('@/services/ads.service', () => ({ getAdsConfig: vi.fn() }));

/** The real reader: test/setup.ts replaces it for every other test. */
async function realLoader(): Promise<AdsConfigModule> {
  return vi.importActual<AdsConfigModule>('./ads-config');
}

describe('loadAdsConfig', () => {
  it('reads the site’s ad configuration', async () => {
    const config = testModeAdsConfig([]);
    vi.mocked(getAdsConfig).mockResolvedValue(config);
    const { loadAdsConfig } = await realLoader();
    await expect(loadAdsConfig()).resolves.toEqual(config);
  });

  it('shows no ad at all when the configuration cannot be read', async () => {
    vi.mocked(getAdsConfig).mockRejectedValue(new Error('API down'));
    vi.resetModules();
    const { loadAdsConfig } = await realLoader();
    await expect(loadAdsConfig()).resolves.toEqual(ADS_OFF_CONFIG);
    expect(logServerWarning).toHaveBeenCalled();
  });
});
