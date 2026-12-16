/** Runs before every unit and component test file. */
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

import { ADS_OFF_CONFIG } from '@zappyo/validation';

// Pages read the ad configuration from the API; component tests draw them with ads off unless a test
// gives its own (`lib/ads-config.test.ts` tests the real reader).
vi.mock('@/lib/ads-config', () => ({ loadAdsConfig: () => Promise.resolve(ADS_OFF_CONFIG) }));

afterEach(() => {
  cleanup();
});
