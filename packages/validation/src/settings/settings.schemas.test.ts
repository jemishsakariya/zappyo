import { describe, expect, it } from 'vitest';

import { DEFAULT_RUNTIME_CONFIG } from '../games/runtime-config.schemas.js';
import {
  ACCENTS,
  AnalyticsSettingsSchema,
  BrandingSettingsSchema,
  defaultRuntimeConfigOf,
  FEATURE_FLAGS,
  FeaturesSettingsSchema,
  PLAYER_DEFAULTS,
  PlayerDefaultsSchema,
  SETTINGS_SECRET_FIELDS,
  ContactSettingsSchema,
  EmailSettingsSchema,
  SubmissionsSettingsSchema,
  GamesSettingsSchema,
  GeneralSettingsSchema,
  MaintenanceSettingsSchema,
  MediaKeySchema,
  PublicSettingsSchema,
  SETTINGS_DEFAULTS,
  SETTINGS_GROUP_KEYS,
  UploadsSettingsSchema,
  SETTINGS_GROUPS,
} from './settings.schemas.js';

describe('settings groups', () => {
  it('has a schema and valid defaults for every group', () => {
    expect(Object.keys(SETTINGS_GROUPS).sort()).toEqual([...SETTINGS_GROUP_KEYS].sort());
    for (const group of SETTINGS_GROUP_KEYS) {
      expect(SETTINGS_GROUPS[group].safeParse(SETTINGS_DEFAULTS[group]).success).toBe(true);
    }
  });

  it('general: trims, requires a site name, refuses unknown fields and themes', () => {
    expect(
      GeneralSettingsSchema.parse({ siteName: '  Zappyo ', tagline: '', defaultTheme: 'light' }),
    ).toEqual({ siteName: 'Zappyo', tagline: '', defaultTheme: 'light', accent: 'purple' });
    expect(
      GeneralSettingsSchema.safeParse({ siteName: ' ', tagline: '', defaultTheme: 'dark' }).success,
    ).toBe(false);
    expect(
      GeneralSettingsSchema.safeParse({ ...SETTINGS_DEFAULTS.general, defaultTheme: 'pink' })
        .success,
    ).toBe(false);
    expect(
      GeneralSettingsSchema.safeParse({ ...SETTINGS_DEFAULTS.general, extra: 1 }).success,
    ).toBe(false);
  });

  it('general: accepts the five accents and refuses any other (P8-BE-16)', () => {
    expect(ACCENTS).toEqual(['purple', 'coral', 'blue', 'violet', 'green']);
    for (const accent of ACCENTS) {
      expect(GeneralSettingsSchema.parse({ ...SETTINGS_DEFAULTS.general, accent }).accent).toBe(
        accent,
      );
    }
    for (const accent of ['pink', 'Green', '', null, 3]) {
      expect(
        GeneralSettingsSchema.safeParse({ ...SETTINGS_DEFAULTS.general, accent }).success,
      ).toBe(false);
    }
  });

  it('general: purple by default, and a group stored before the accent existed reads as purple', () => {
    expect(SETTINGS_DEFAULTS.general.accent).toBe('purple');
    const storedBeforeAccent = { siteName: 'Zappyo', tagline: 'Play.', defaultTheme: 'dark' };
    expect(GeneralSettingsSchema.parse(storedBeforeAccent).accent).toBe('purple');
  });

  it('branding: holds media keys or nothing, never a URL or a path trick', () => {
    const key = 'media/2026/12/0190f0f0-0000-7000-8000-000000000001/w640.webp';
    expect(
      BrandingSettingsSchema.parse({ logoKey: key, iconKey: null, faviconKey: null }).logoKey,
    ).toBe(key);
    for (const bad of [
      'https://assets.zappyo.games/media/x.webp',
      'games/abc/builds/x/index.html',
      'media/../manifests/x.json',
      'media//x.webp',
    ]) {
      expect(MediaKeySchema.safeParse(bad).success).toBe(false);
    }
  });

  it('maintenance: Retry-After between one minute and one day', () => {
    const valid = { isEnabled: true, message: 'Back soon', retryAfterSeconds: 600 };
    expect(MaintenanceSettingsSchema.safeParse(valid).success).toBe(true);
    expect(MaintenanceSettingsSchema.safeParse({ ...valid, retryAfterSeconds: 5 }).success).toBe(
      false,
    );
    expect(
      MaintenanceSettingsSchema.safeParse({ ...valid, retryAfterSeconds: 2 * 86_400 }).success,
    ).toBe(false);
    expect(MaintenanceSettingsSchema.safeParse({ ...valid, isEnabled: 'yes' }).success).toBe(false);
  });

  it('uploads: positive limits, and a single file never above the extracted total', () => {
    const valid = SETTINGS_DEFAULTS.uploads;
    expect(UploadsSettingsSchema.safeParse(valid).success).toBe(true);
    expect(UploadsSettingsSchema.safeParse({ ...valid, maxFileCount: 0 }).success).toBe(false);
    expect(
      UploadsSettingsSchema.safeParse({
        ...valid,
        maxSingleFileBytes: valid.maxExtractedBytes + 1,
      }).success,
    ).toBe(false);
    expect(UploadsSettingsSchema.safeParse({ ...valid, extra: 1 }).success).toBe(false);
  });

  it('uploads: forbidden extensions are lowercase and start with a dot', () => {
    const valid = SETTINGS_DEFAULTS.uploads;
    expect(valid.forbiddenFileExtensions).toContain('.php');
    for (const extension of ['php', '.PHP', '.p h p', '']) {
      expect(
        UploadsSettingsSchema.safeParse({ ...valid, forbiddenFileExtensions: [extension] }).success,
      ).toBe(false);
    }
    expect(UploadsSettingsSchema.safeParse({ ...valid, forbiddenFileExtensions: [] }).success).toBe(
      true,
    );
  });

  it('games: trusted domains are names, lowercased, each once', () => {
    expect(SETTINGS_DEFAULTS.games.trustedExternalDomains).toEqual([]);
    const parsed = GamesSettingsSchema.parse({
      ...SETTINGS_DEFAULTS.games,
      trustedExternalDomains: [' GameZop.com ', 'html5games.com', 'play.my-games.co.uk'],
    });
    expect(parsed.trustedExternalDomains).toEqual([
      'gamezop.com',
      'html5games.com',
      'play.my-games.co.uk',
    ]);
    for (const domain of [
      'https://gamezop.com',
      'gamezop.com/games',
      'localhost',
      '127.0.0.1',
      '*.gamezop.com',
      '-bad.com',
      'bad-.com',
      'gamezop',
      '',
    ]) {
      expect(
        GamesSettingsSchema.safeParse({
          ...SETTINGS_DEFAULTS.games,
          trustedExternalDomains: [domain],
        }).success,
        domain,
      ).toBe(false);
    }
    expect(
      GamesSettingsSchema.safeParse({
        ...SETTINGS_DEFAULTS.games,
        trustedExternalDomains: ['a.com', 'A.com'],
      }).success,
    ).toBe(false);
    expect(GamesSettingsSchema.safeParse({ ...SETTINGS_DEFAULTS.games, extra: 1 }).success).toBe(
      false,
    );
  });

  it('games: keeps 5 inactive builds for 7 days by default, at least one, whole numbers', () => {
    expect(SETTINGS_DEFAULTS.games).toMatchObject({
      keptInactiveBuilds: 5,
      inactiveBuildMinAgeDays: 7,
    });
    for (const change of [
      { keptInactiveBuilds: 0 },
      { keptInactiveBuilds: 51 },
      { keptInactiveBuilds: 2.5 },
      { inactiveBuildMinAgeDays: -1 },
      { inactiveBuildMinAgeDays: 366 },
    ]) {
      expect(
        GamesSettingsSchema.safeParse({ ...SETTINGS_DEFAULTS.games, ...change }).success,
        JSON.stringify(change),
      ).toBe(false);
    }
    expect(
      GamesSettingsSchema.safeParse({
        ...SETTINGS_DEFAULTS.games,
        keptInactiveBuilds: 1,
        inactiveBuildMinAgeDays: 0,
      }).success,
    ).toBe(true);
  });
});

describe('PublicSettingsSchema', () => {
  const ANSWER = {
    siteName: 'Zappyo',
    tagline: 'Play.',
    defaultTheme: 'dark',
    branding: { logoUrl: null, iconUrl: null, faviconUrl: null },
    maintenance: { isEnabled: false, message: '', retryAfterSeconds: 600 },
  };

  it('carries the trusted external domains', () => {
    expect(
      PublicSettingsSchema.parse({ ...ANSWER, trustedExternalDomains: ['gamezop.com'] })
        .trustedExternalDomains,
    ).toEqual(['gamezop.com']);
  });

  it('reads an answer saved before the domains existed as having none', () => {
    expect(PublicSettingsSchema.parse(ANSWER).trustedExternalDomains).toEqual([]);
  });

  it('reads an answer saved before Phase 6 as submissions closed', () => {
    expect(PublicSettingsSchema.parse(ANSWER).submissionsOpen).toBe(false);
  });

  it('carries the accent, and reads an answer saved before it existed as purple', () => {
    expect(PublicSettingsSchema.parse({ ...ANSWER, accent: 'green' }).accent).toBe('green');
    expect(PublicSettingsSchema.parse(ANSWER).accent).toBe('purple');
    expect(PublicSettingsSchema.safeParse({ ...ANSWER, accent: 'pink' }).success).toBe(false);
  });
});

describe('Phase 6 settings groups (decision 0028 section 3)', () => {
  it('submissions: open, every game type but CUSTOM, and the limits of the decision by default', () => {
    expect(SETTINGS_DEFAULTS.submissions).toMatchObject({
      isOpen: true,
      maxZipSizeMb: 500,
      maxImageSizeMb: 5,
      maxScreenshots: 8,
      maxPerEmailPerDay: 3,
      unverifiedExpiryHours: 72,
      changesRequestedExpiryDays: 30,
      rejectedRetentionDays: 90,
    });
    expect(SETTINGS_DEFAULTS.submissions.allowedGameTypes).not.toContain('CUSTOM');
    expect(SETTINGS_DEFAULTS.submissions.allowedGameTypes).toContain('EXTERNAL_IFRAME');
    expect(
      SubmissionsSettingsSchema.safeParse({
        ...SETTINGS_DEFAULTS.submissions,
        allowedGameTypes: [],
      }).success,
    ).toBe(false);
  });

  it('email: an empty reply address means none; at most 10 staff addresses, each once', () => {
    expect(SETTINGS_DEFAULTS.email).toEqual({
      senderName: 'Zappyo',
      replyToAddress: '',
      staffNotificationAddresses: [],
    });
    const addresses = Array.from({ length: 11 }, (_, index) => `staff${index}@example.com`);
    expect(
      EmailSettingsSchema.safeParse({
        ...SETTINGS_DEFAULTS.email,
        staffNotificationAddresses: addresses,
      }).success,
    ).toBe(false);
    expect(
      EmailSettingsSchema.safeParse({
        ...SETTINGS_DEFAULTS.email,
        staffNotificationAddresses: ['a@example.com', 'A@example.com'],
      }).success,
    ).toBe(false);
    expect(
      EmailSettingsSchema.safeParse({ ...SETTINGS_DEFAULTS.email, replyToAddress: 'not an email' })
        .success,
    ).toBe(false);
  });

  it('contact: the seven inquiry types by default, keys unique', () => {
    expect(SETTINGS_DEFAULTS.contact.inquiryTypes.map((type) => type.key)).toEqual([
      'GENERAL',
      'GAME_PROBLEM',
      'ADVERTISING',
      'PARTNERSHIP',
      'COPYRIGHT',
      'PRIVACY',
      'OTHER',
    ]);
    expect(
      ContactSettingsSchema.safeParse({
        inquiryTypes: [
          { key: 'GENERAL', label: 'General' },
          { key: 'GENERAL', label: 'Again' },
        ],
      }).success,
    ).toBe(false);
  });
});

describe('Phase 7 settings groups (decision 0030 sections 4 and 7)', () => {
  it('analytics: collects, keeps raw events 90 days and ranks with the decided numbers by default', () => {
    expect(SETTINGS_DEFAULTS.analytics).toEqual({
      isCollecting: true,
      rawEventRetentionDays: 90,
      trendingWindowDays: 7,
      trendingHalfLifeDays: 2,
      popularWindowDays: 30,
      minimumVisitors: 5,
      hotBadgeTopCount: 12,
      topBadgeTopCount: 12,
      googleAnalyticsMeasurementId: '',
    });
    expect(SETTINGS_SECRET_FIELDS.analytics).toEqual([]);
  });

  it('analytics: keeps the numbers within bounds', () => {
    for (const change of [
      { rawEventRetentionDays: 1 },
      { trendingWindowDays: 0 },
      { trendingHalfLifeDays: 8 },
      { popularWindowDays: 366 },
      { minimumVisitors: -1 },
      { hotBadgeTopCount: 101 },
      { topBadgeTopCount: 1.5 },
      { googleAnalyticsMeasurementId: 'UA-12345-1' },
      { extra: true },
    ]) {
      expect(
        AnalyticsSettingsSchema.safeParse({ ...SETTINGS_DEFAULTS.analytics, ...change }).success,
        JSON.stringify(change),
      ).toBe(false);
    }
    expect(
      AnalyticsSettingsSchema.parse({
        ...SETTINGS_DEFAULTS.analytics,
        hotBadgeTopCount: 0,
        googleAnalyticsMeasurementId: ' g-ab12cd34ef ',
      }).googleAnalyticsMeasurementId,
    ).toBe('G-AB12CD34EF');
  });

  it('features: ratings, favorites and game reports, all on by default', () => {
    expect(SETTINGS_DEFAULTS.features).toEqual({
      ratings: true,
      favorites: true,
      gameReports: true,
    });
    expect(Object.keys(FeaturesSettingsSchema.shape)).toEqual([...FEATURE_FLAGS]);
    expect(
      FeaturesSettingsSchema.safeParse({ ...SETTINGS_DEFAULTS.features, registration: false })
        .success,
    ).toBe(false);
    expect(FeaturesSettingsSchema.safeParse({ ratings: false, favorites: true }).success).toBe(
      false,
    );
  });

  it('games: the default player behaviour is the runtime configuration default', () => {
    expect(SETTINGS_DEFAULTS.games.playerDefaults).toEqual({
      aspectRatio: DEFAULT_RUNTIME_CONFIG.aspectRatio,
      orientation: DEFAULT_RUNTIME_CONFIG.orientation,
      isFullscreenAllowed: DEFAULT_RUNTIME_CONFIG.isFullscreenAllowed,
      loadingTimeoutSeconds: 60,
    });
    expect(
      PlayerDefaultsSchema.safeParse({ ...PLAYER_DEFAULTS, loadingTimeoutSeconds: 4 }).success,
    ).toBe(false);
    expect(
      PlayerDefaultsSchema.safeParse({ ...PLAYER_DEFAULTS, aspectRatio: 'wide' }).success,
    ).toBe(false);
  });

  it('games: a save from a screen that does not know the player defaults stores the defaults', () => {
    const { playerDefaults: _unknown, ...phase2Values } = SETTINGS_DEFAULTS.games;
    expect(GamesSettingsSchema.parse(phase2Values).playerDefaults).toEqual(PLAYER_DEFAULTS);
  });

  it('games: a game without its own runtime configuration takes the player defaults (P7-BE-10)', () => {
    expect(defaultRuntimeConfigOf(PLAYER_DEFAULTS)).toEqual({
      ...DEFAULT_RUNTIME_CONFIG,
      updatedAt: null,
    });
    const changed = defaultRuntimeConfigOf({
      aspectRatio: '4:3',
      orientation: 'LANDSCAPE',
      isFullscreenAllowed: false,
      loadingTimeoutSeconds: 120,
    });
    expect(changed).toMatchObject({
      aspectRatio: '4:3',
      orientation: 'LANDSCAPE',
      isFullscreenAllowed: false,
      loadingTimeoutSeconds: 120,
      // Never site-wide: these stay the column defaults.
      iframePermissions: [],
      sandboxFlags: [],
      networkAllowlist: [],
      isCrossOriginIsolated: false,
      updatedAt: null,
    });
  });

  it('public settings: the analytics switch, the Google Analytics id and the three flags', () => {
    const answer = {
      siteName: 'Zappyo',
      tagline: 'Play.',
      defaultTheme: 'dark',
      branding: { logoUrl: null, iconUrl: null, faviconUrl: null },
      maintenance: { isEnabled: false, message: '', retryAfterSeconds: 600 },
    };
    // An answer saved before Phase 7 sends nothing and shows every feature.
    expect(PublicSettingsSchema.parse(answer)).toMatchObject({
      analyticsCollecting: false,
      googleAnalyticsMeasurementId: null,
      features: { ratings: true, favorites: true, gameReports: true },
    });
    expect(
      PublicSettingsSchema.parse({
        ...answer,
        analyticsCollecting: true,
        googleAnalyticsMeasurementId: 'G-AB12CD34EF',
        features: { ratings: false, favorites: true, gameReports: true },
      }),
    ).toMatchObject({
      analyticsCollecting: true,
      googleAnalyticsMeasurementId: 'G-AB12CD34EF',
      features: { ratings: false },
    });
  });
});
