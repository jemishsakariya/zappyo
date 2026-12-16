import {
  ADS_OFF_CONFIG,
  SYSTEM_AD_PLACEMENTS,
  type PublicAdPlacement,
  type PublicAdsConfig,
} from '@zappyo/validation';

/** A system placement as the public configuration lists it in test mode (filled by the test provider). */
export function testPlacement(
  key: string,
  changes: Partial<PublicAdPlacement> = {},
): PublicAdPlacement {
  const seed = SYSTEM_AD_PLACEMENTS.find((placement) => placement.key === key);
  return {
    key,
    pageTypes: seed === undefined ? ['home'] : [...seed.pageTypes],
    devices: ['DESKTOP', 'PHONE'],
    sizes: seed?.sizes ?? {
      desktop: { width: 728, height: 90 },
      phone: { width: 320, height: 100 },
    },
    filledBy: null,
    unitId: null,
    campaigns: [],
    ...changes,
  };
}

/** Ads on in test mode with these placements: every slot is filled by the `test` provider. */
export function testModeAdsConfig(
  placements: readonly PublicAdPlacement[],
  changes: Partial<PublicAdsConfig> = {},
): PublicAdsConfig {
  return {
    ...ADS_OFF_CONFIG,
    isEnabled: true,
    testMode: true,
    placements: [...placements],
    ...changes,
  };
}

export { ADS_OFF_CONFIG };
