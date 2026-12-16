import type {
  AdminAdCampaign,
  AdminAdPlacement,
  AdminAdProvider,
  AdminAdsSettings,
  AdminAdsTxt,
  AdminAdUnit,
  AdminConsentSettings,
  AdminGameAds,
  AdReport,
  AdsOverview,
  AdsStatus,
} from '@zappyo/validation';

/** Sample advertising data for the component tests: valid by the shared contracts (decision 0027). */

const UPDATED_AT = '2026-12-10T10:00:00.000Z';

export const AD_IDS = {
  internal: '01900000-0000-7000-8000-00000000a001',
  adsense: '01900000-0000-7000-8000-00000000a002',
  h5: '01900000-0000-7000-8000-00000000a003',
  leaderboard: '01900000-0000-7000-8000-00000000b001',
  belowPlayer: '01900000-0000-7000-8000-00000000b002',
  custom: '01900000-0000-7000-8000-00000000b003',
  unit: '01900000-0000-7000-8000-00000000c001',
  campaign: '01900000-0000-7000-8000-00000000d001',
  otherCampaign: '01900000-0000-7000-8000-00000000d002',
  image: '01900000-0000-7000-8000-00000000e001',
} as const;

export function sampleAdsStatus(overrides: Partial<AdsStatus> = {}): AdsStatus {
  return { adsEnabled: true, testMode: false, offReason: '', ...overrides };
}

export function sampleAdsOverview(overrides: Partial<AdsOverview> = {}): AdsOverview {
  return {
    status: sampleAdsStatus(),
    providers: [
      {
        key: 'internal_promo',
        name: 'Internal promotions',
        isEnabled: true,
        needsApproval: false,
        connectionStatus: 'OK',
      },
      {
        key: 'adsense_display',
        name: 'AdSense display',
        isEnabled: false,
        needsApproval: true,
        connectionStatus: 'NOT_CHECKED',
      },
      {
        key: 'h5_games_ads',
        name: 'H5 Games Ads',
        isEnabled: false,
        needsApproval: true,
        connectionStatus: 'NOT_CHECKED',
      },
    ],
    placements: { total: 6, enabled: 2 },
    runningCampaigns: 1,
    consentTool: 'NONE',
    ...overrides,
  };
}

export function sampleAdProvider(overrides: Partial<AdminAdProvider> = {}): AdminAdProvider {
  return {
    id: AD_IDS.adsense,
    key: 'adsense_display',
    name: 'AdSense display',
    formats: ['DISPLAY'],
    isEnabled: false,
    publicConfig: { publisherId: null },
    secrets: { reportingRefreshToken: { isSet: false } },
    missingFields: ['publisherId'],
    needsApproval: true,
    connectionStatus: 'NOT_CHECKED',
    connectionMessage: '',
    lastCheckedAt: null,
    updatedAt: UPDATED_AT,
    ...overrides,
  };
}

/** The three seeded providers, all off but the internal promotions. */
export function sampleAdProviders(): AdminAdProvider[] {
  return [
    sampleAdProvider({
      id: AD_IDS.internal,
      key: 'internal_promo',
      name: 'Internal promotions',
      formats: ['DISPLAY'],
      isEnabled: true,
      publicConfig: {},
      secrets: {},
      missingFields: [],
      needsApproval: false,
      connectionStatus: 'OK',
    }),
    sampleAdProvider(),
    sampleAdProvider({
      id: AD_IDS.h5,
      key: 'h5_games_ads',
      name: 'H5 Games Ads',
      formats: ['INTERSTITIAL', 'REWARDED'],
      publicConfig: { publisherId: null, adChannelId: null },
      secrets: { reportingRefreshToken: { isSet: false } },
    }),
  ];
}

export function sampleAdPlacement(overrides: Partial<AdminAdPlacement> = {}): AdminAdPlacement {
  return {
    id: AD_IDS.leaderboard,
    key: 'home_leaderboard',
    name: 'Homepage leaderboard',
    description: 'Between homepage sections, where the homepage layout puts its ad section.',
    isSystem: true,
    pageTypes: ['home'],
    allowedPageTypes: ['home'],
    devices: ['DESKTOP', 'PHONE'],
    sizes: { desktop: { width: 728, height: 90 }, phone: { width: 320, height: 100 } },
    filledBy: 'internal_promo',
    isEnabled: true,
    sortOrder: 1,
    unit: null,
    runningCampaigns: 1,
    updatedAt: UPDATED_AT,
    ...overrides,
  };
}

export function sampleAdPlacements(): AdminAdPlacement[] {
  return [
    sampleAdPlacement(),
    sampleAdPlacement({
      id: AD_IDS.belowPlayer,
      key: 'game_below_player',
      name: 'Below the player',
      description: 'Under the game player on game pages.',
      pageTypes: ['game'],
      allowedPageTypes: ['game'],
      filledBy: null,
      isEnabled: false,
      sortOrder: 3,
      runningCampaigns: 0,
    }),
  ];
}

export function sampleAdUnit(overrides: Partial<AdminAdUnit> = {}): AdminAdUnit {
  return {
    id: AD_IDS.unit,
    provider: 'adsense_display',
    format: 'DISPLAY',
    name: 'Leaderboard unit',
    providerUnitId: '1234567890',
    placement: { id: AD_IDS.belowPlayer, key: 'game_below_player', name: 'Below the player' },
    isEnabled: true,
    createdAt: UPDATED_AT,
    updatedAt: UPDATED_AT,
    ...overrides,
  };
}

export function sampleAdCampaign(overrides: Partial<AdminAdCampaign> = {}): AdminAdCampaign {
  return {
    id: AD_IDS.campaign,
    kind: 'PROMO',
    name: 'Winter games',
    imageMediaId: AD_IDS.image,
    image: {
      id: AD_IDS.image,
      kind: 'IMAGE',
      status: 'READY',
      url: 'https://assets.example.test/media/e1/728.webp',
      width: 728,
      height: 90,
      altText: 'Snowy game banner',
    },
    targetUrl: '/collections/winter',
    altText: 'Play our winter games',
    startsAt: '2026-12-01T00:00:00.000Z',
    endsAt: '2027-01-31T00:00:00.000Z',
    priority: 10,
    isEnabled: true,
    status: 'RUNNING',
    placements: [{ id: AD_IDS.leaderboard, key: 'home_leaderboard', name: 'Homepage leaderboard' }],
    createdAt: UPDATED_AT,
    updatedAt: UPDATED_AT,
    ...overrides,
  };
}

export function sampleAdsSettings(overrides: Partial<AdminAdsSettings> = {}): AdminAdsSettings {
  return {
    testMode: false,
    interstitialMinSeconds: 180,
    interstitialMaxPerSession: 6,
    preGameAdsEnabled: false,
    midGameAdsEnabled: true,
    updatedAt: UPDATED_AT,
    ...overrides,
  };
}

export function sampleConsentSettings(
  overrides: Partial<AdminConsentSettings> = {},
): AdminConsentSettings {
  return {
    requireConsent: true,
    tool: 'NONE',
    toolId: null,
    withoutConsent: 'NO_PROVIDER_ADS',
    updatedAt: UPDATED_AT,
    ...overrides,
  };
}

export const SUGGESTED_LINE = 'google.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0';

export function sampleAdsTxt(overrides: Partial<AdminAdsTxt> = {}): AdminAdsTxt {
  return {
    content: '# Zappyo\nexample.com, 123, DIRECT\n',
    suggestedLines: [SUGGESTED_LINE],
    updatedAt: UPDATED_AT,
    ...overrides,
  };
}

const ZERO_METRICS = {
  adRequests: 0,
  impressions: 0,
  clicks: 0,
  estimatedEarningsMicros: 0,
  fillRate: null,
  clickThroughRate: null,
  cpmMicros: null,
  rpmMicros: null,
};

/** No provider has reported yet: the honest empty report. */
export function sampleWaitingReport(): AdReport {
  return {
    status: 'WAITING_FOR_PROVIDER_APPROVAL',
    providers: [],
    currency: null,
    breakdown: 'date',
    totals: ZERO_METRICS,
    rows: [],
  };
}

export function sampleReadyReport(overrides: Partial<AdReport> = {}): AdReport {
  return {
    status: 'READY',
    providers: ['adsense_display'],
    currency: 'EUR',
    breakdown: 'date',
    totals: {
      adRequests: 2_000,
      impressions: 1_500,
      clicks: 30,
      estimatedEarningsMicros: 4_500_000,
      fillRate: 0.75,
      clickThroughRate: 0.02,
      cpmMicros: 3_000_000,
      rpmMicros: 2_250_000,
    },
    rows: [
      {
        key: '2026-12-15',
        adRequests: 2_000,
        impressions: 1_500,
        clicks: 30,
        estimatedEarningsMicros: 4_500_000,
        fillRate: 0.75,
        clickThroughRate: 0.02,
        cpmMicros: 3_000_000,
        rpmMicros: 2_250_000,
      },
    ],
    ...overrides,
  };
}

export function sampleGameAds(overrides: Partial<AdminGameAds> = {}): AdminGameAds {
  return {
    isAdsEnabled: true,
    capabilities: { interstitial: true, rewarded: false },
    ageClassification: 'ALL_AGES',
    updatedAt: '2026-12-01T10:00:00.000Z',
    ...overrides,
  };
}
