import { describe, expect, it } from 'vitest';

import {
  BrandingSettingsSchema,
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
    ).toEqual({ siteName: 'Zappyo', tagline: '', defaultTheme: 'light' });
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
