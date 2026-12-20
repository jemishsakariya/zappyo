/**
 * Settings groups (kyp/backend/api-design.md, settings). One Zod schema and one default per group; the API
 * stores a group as one row of `site_settings`. To add a group: add its schema and defaults here, add it
 * to `SETTINGS_GROUPS`, and seed it (the seed reads `SETTINGS_DEFAULTS`).
 *
 * Phase 1 ships `general`, `branding` and `maintenance`; Phase 2 adds `uploads` and `games`; Phase 3 adds
 * `registration` and `player`; Phase 4 adds `seo`; Phase 5 adds `ads` and `consent`; Phase 6 adds
 * `submissions`, `email` and `contact` (decision 0028 section 3); Phase 7 adds `analytics` and `features` and
 * the default player behaviour in `games` (decision 0030 sections 4 and 7). File settings hold storage keys,
 * never URLs: the API turns them into URLs when it answers.
 */
import { z } from 'zod';

import {
  PROGRESS_MAX_BYTES,
  PROGRESS_MIN_LIMIT_BYTES,
} from '../player-library/progress.schemas.js';
import { AdProviderKeySchema } from '../ads/ad-enums.js';
import {
  ADS_SETTINGS_DEFAULTS,
  AdsSettingsSchema,
  CONSENT_SETTINGS_DEFAULTS,
  ConsentSettingsSchema,
  ConsentToolSchema,
} from '../ads/ads-settings.js';
import { TitleTemplateSchema } from '../seo/seo-templates.js';
import { EmailSchema } from '../common/email.js';
import { GAME_TYPES, GameOrientationSchema, GameTypeSchema } from '../games/game-enums.js';
import {
  AspectRatioSchema,
  DEFAULT_RUNTIME_CONFIG,
  LOADING_TIMEOUT_SECONDS,
  RuntimeConfigSchema,
  type RuntimeConfig,
} from '../games/runtime-config.schemas.js';
import { ContactInquiryTypeSchema } from '../contact/contact.schemas.js';

/** A key in the media bucket (`media/…`), as `@zappyo/storage` builds them. Never a URL. */
export const MediaKeySchema = z
  .string()
  .max(300)
  .regex(/^media\/[A-Za-z0-9._/-]+$/, 'Must be a media file key.')
  .refine((key) => !key.split('/').some((part) => part === '' || part === '.' || part === '..'), {
    message: 'Must be a media file key.',
  });

export const THEMES = ['light', 'dark'] as const;
export const ThemeSchema = z.enum(THEMES);

/**
 * The website's accent colours (kyp/frontend/ui-ux-design-system.md section 3.3, FE-0009). Purple, from the
 * logo, is the default; the website sets `data-accent` on `<html>` for the other four.
 */
export const ACCENTS = ['purple', 'coral', 'blue', 'violet', 'green'] as const;
export const AccentSchema = z.enum(ACCENTS);
export type Accent = z.infer<typeof AccentSchema>;
/** The accent of the brand, used while none is chosen. */
export const DEFAULT_ACCENT: Accent = 'purple';

export const GeneralSettingsSchema = z.strictObject({
  siteName: z.string().trim().min(1, 'Enter the site name.').max(60),
  /** One short line, used in the footer and as the default description. */
  tagline: z.string().trim().max(160),
  /** The theme a first-time visitor sees (dark at launch). */
  defaultTheme: ThemeSchema,
  /**
   * The website's accent colour (P8-BE-16). A group stored before it existed, or a save from a screen built
   * before it, reads as purple.
   */
  accent: AccentSchema.default(DEFAULT_ACCENT),
});

export const BrandingSettingsSchema = z.strictObject({
  /** The full logo, a media key. One file serves both themes (kyp/frontend/ui-ux-design-system.md). */
  logoKey: MediaKeySchema.nullable(),
  /** The square icon (app icon, social image fallback). */
  iconKey: MediaKeySchema.nullable(),
  faviconKey: MediaKeySchema.nullable(),
});

const MINUTE = 60;
const DAY = 24 * 60 * MINUTE;

export const MaintenanceSettingsSchema = z.strictObject({
  /** When on, public routes answer `503 MAINTENANCE_MODE`; the admin panel keeps working. */
  isEnabled: z.boolean(),
  /** Shown to visitors on the maintenance page. */
  message: z.string().trim().max(500),
  /** Sent as `Retry-After`. */
  retryAfterSeconds: z.number().int().min(MINUTE).max(DAY),
});

const MB = 1024 * 1024;
const GB = 1024 * MB;

/**
 * Upload and archive limits (kyp/backend/game-pipeline.md sections 4 and 6). The API checks declared sizes
 * before it signs anything; the worker checks the real sizes while it extracts.
 */
export const UploadsSettingsSchema = z
  .strictObject({
    /** The largest game ZIP an admin may upload. */
    maxArchiveBytes: z
      .number()
      .int()
      .min(MB)
      .max(20 * GB),
    /** The largest total a build may have once extracted (or a folder upload in all). */
    maxExtractedBytes: z
      .number()
      .int()
      .min(MB)
      .max(20 * GB),
    /** The most files a build may have. */
    maxFileCount: z.number().int().min(1).max(100_000),
    /** The largest single file inside a build. */
    maxSingleFileBytes: z
      .number()
      .int()
      .min(MB)
      .max(20 * GB),
    /** Archive and per-entry compression ratio above which a ZIP is treated as a ZIP bomb. */
    maxCompressionRatio: z.number().int().min(2).max(1_000),
    /**
     * File types a build may never contain: server-side scripts and native programs
     * (kyp/backend/game-pipeline.md section 6). Matched against the end of each file name, any case.
     */
    forbiddenFileExtensions: z
      .array(
        z
          .string()
          .regex(
            /^\.[a-z0-9]{1,20}$/u,
            'Use a lowercase extension that starts with a dot, like .php.',
          ),
      )
      .max(200),
    /** The largest media file (image or video) an admin may upload. */
    maxMediaBytes: z.number().int().min(MB).max(GB),
    /** How long an upload may stay unfinished before it expires and its parts are deleted. */
    sessionLifetimeHours: z
      .number()
      .int()
      .min(1)
      .max(7 * 24),
  })
  .refine((values) => values.maxSingleFileBytes <= values.maxExtractedBytes, {
    message: 'The single-file limit cannot be above the extracted-size limit.',
    path: ['maxSingleFileBytes'],
  });

/**
 * A domain on the trusted external domains list, for example `gamezop.com`: lowercase letters, digits and
 * hyphens in dot-separated labels, ending in a name (never an IP address). It also allows its subdomains.
 */
export const TrustedDomainSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(253)
  .regex(
    /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/,
    'Use a domain name such as gamezop.com, without https:// or a path.',
  );

/**
 * How the player treats a game whose own runtime configuration does not say otherwise (decision 0030
 * section 7): today's `DEFAULT_RUNTIME_CONFIG` values. Permissions, sandbox flags and network hosts stay per
 * game, never site-wide.
 */
export const PlayerDefaultsSchema = z.strictObject({
  aspectRatio: AspectRatioSchema,
  orientation: GameOrientationSchema,
  isFullscreenAllowed: z.boolean(),
  loadingTimeoutSeconds: z
    .number()
    .int()
    .min(LOADING_TIMEOUT_SECONDS.min)
    .max(LOADING_TIMEOUT_SECONDS.max),
});

/** The player defaults every install starts with: the runtime configuration's own defaults. */
export const PLAYER_DEFAULTS: z.infer<typeof PlayerDefaultsSchema> = {
  aspectRatio: DEFAULT_RUNTIME_CONFIG.aspectRatio,
  orientation: DEFAULT_RUNTIME_CONFIG.orientation,
  isFullscreenAllowed: DEFAULT_RUNTIME_CONFIG.isFullscreenAllowed,
  loadingTimeoutSeconds: DEFAULT_RUNTIME_CONFIG.loadingTimeoutSeconds,
};

/**
 * The runtime configuration of a game that has none of its own (decision 0030 section 7): the column
 * defaults with the site's player defaults on top, and `updatedAt: null`. A new game starts from it too.
 */
export function defaultRuntimeConfigOf(
  playerDefaults: z.infer<typeof PlayerDefaultsSchema>,
): RuntimeConfig {
  return RuntimeConfigSchema.parse({
    ...DEFAULT_RUNTIME_CONFIG,
    ...playerDefaults,
    updatedAt: null,
  });
}

/** Game settings (kyp/backend/game-pipeline.md section 12). */
export const GamesSettingsSchema = z.strictObject({
  /**
   * The only domains an external game (Method C) may come from. A listed domain also allows its
   * subdomains. Empty: no external game can pass the check.
   */
  trustedExternalDomains: z
    .array(TrustedDomainSchema)
    .max(200)
    .refine((domains) => new Set(domains).size === domains.length, {
      message: 'Each domain may appear once.',
    }),
  /**
   * Build retention (kyp/backend/database-design.md section 14): each game keeps the files of its newest
   * `keptInactiveBuilds` ready builds besides the active one. Older ones lose their files once they are
   * at least `inactiveBuildMinAgeDays` old. The active build is never deleted.
   */
  keptInactiveBuilds: z.number().int().min(1).max(50),
  inactiveBuildMinAgeDays: z.number().int().min(0).max(365),
  /**
   * The default player behaviour (Phase 7). A save without it, from a screen built before it existed,
   * stores the defaults: such a screen must send the loaded value back.
   */
  playerDefaults: PlayerDefaultsSchema.default(PLAYER_DEFAULTS),
});

/**
 * Player accounts (kyp/backend/auth-and-permissions.md section 11). Off by default: the website then hides
 * Log in, and `POST /v1/auth/register` is refused. Players who already have an account can still sign in.
 */
export const RegistrationSettingsSchema = z.strictObject({
  isOpen: z.boolean(),
});

/**
 * Player features (decision BE-0022): a game's rating is shown only once it has at least
 * `ratingMinimumVotes` votes (`0` shows it from the first vote). Saved progress (decision BE-0023): one
 * save may be at most `progressMaxBytes` bytes of JSON text, never more than the Game SDK's limit.
 */
export const PlayerSettingsSchema = z.strictObject({
  ratingMinimumVotes: z.number().int().min(0).max(10_000),
  progressMaxBytes: z.number().int().min(PROGRESS_MIN_LIMIT_BYTES).max(PROGRESS_MAX_BYTES),
});

/** A site origin such as `https://zappyo.games`: no path, no trailing slash. */
export const SiteOriginSchema = z
  .string()
  .trim()
  .max(200)
  .regex(/^https?:\/\/[a-z0-9.-]+(?::\d{1,5})?$/, 'Use an address such as https://zappyo.games.');

/** A search engine's site verification value (the `content` of its meta tag). */
export const SiteVerificationSchema = z
  .string()
  .trim()
  .max(100)
  .regex(/^[A-Za-z0-9_-]*$/, 'Paste only the code, without the meta tag around it.');

/** A path pattern for `robots.txt`, such as `/old-section/` or `/*.json$`. */
export const RobotsPathSchema = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .regex(/^\/[A-Za-z0-9._~\-/*$%]*$/, 'Use a path that starts with /.');

function eachOnce(values: readonly string[]): boolean {
  return new Set(values).size === values.length;
}

/**
 * Search engine settings (kyp/frontend/seo.md section 12, decision 0025 point 7): title templates, the
 * default description and social image, the canonical origin, verification codes, the link hosts that keep
 * `follow`, and the indexing rules for whole page types. The Google Analytics id is in `analytics` (Phase 7).
 */
export const SeoSettingsSchema = z.strictObject({
  titleTemplates: z.strictObject({
    home: TitleTemplateSchema,
    game: TitleTemplateSchema,
    category: TitleTemplateSchema,
    tag: TitleTemplateSchema,
    collection: TitleTemplateSchema,
    list: TitleTemplateSchema,
    page: TitleTemplateSchema,
    blogPost: TitleTemplateSchema,
  }),
  /** The description of a page that has none of its own. Empty: the tagline. */
  defaultDescription: z.string().trim().max(300),
  /** The image shared on social sites when a page has none (a media key, 1200×630 is best). */
  defaultSocialImageKey: MediaKeySchema.nullable(),
  /** The one host the site is served on, for canonical URLs. `null`: the website's own address. */
  canonicalOrigin: SiteOriginSchema.nullable(),
  googleSiteVerification: SiteVerificationSchema,
  bingSiteVerification: SiteVerificationSchema,
  /**
   * Links in content to these hosts (and their subdomains) keep `follow`; every other external link gets
   * `nofollow`. Applies to content saved afterwards: the HTML is cleaned when it is saved.
   */
  trustedLinkHosts: z
    .array(TrustedDomainSchema)
    .max(200)
    .refine(eachOnce, { message: 'Each host may appear once.' }),
  /** A category page is indexed only with at least this many public games (and when not set to noindex). */
  categoryMinGamesToIndex: z.number().int().min(0).max(1_000),
  /** A tag page is indexed only with at least this many public games (and when not set to noindex). */
  tagMinGamesToIndex: z.number().int().min(0).max(1_000),
  /** Extra `Disallow` lines for `robots.txt`; the admin and game paths are always disallowed. */
  robotsDisallowedPaths: z
    .array(RobotsPathSchema)
    .max(50)
    .refine(eachOnce, { message: 'Each path may appear once.' }),
});

/**
 * Developer submissions (decision 0028 section 3). Submissions are open only when `isOpen` is on **and** the
 * `developer-terms` page is published.
 */
export const SubmissionsSettingsSchema = z.strictObject({
  isOpen: z.boolean(),
  allowedGameTypes: z
    .array(GameTypeSchema)
    .min(1, 'Allow at least one game type.')
    .refine(eachOnce, { message: 'Each game type may appear once.' }),
  maxZipSizeMb: z.number().int().min(1).max(5_000),
  maxImageSizeMb: z.number().int().min(1).max(50),
  maxScreenshots: z.number().int().min(0).max(20),
  /** Submissions one email address may send in 24 hours (`429 SUBMISSION_LIMIT_REACHED` above). */
  maxPerEmailPerDay: z.number().int().min(1).max(100),
  /** A submission not verified and finished in this time expires and its files are deleted. */
  unverifiedExpiryHours: z
    .number()
    .int()
    .min(1)
    .max(24 * 30),
  /** A submission with changes requested and no new files in this time expires. */
  changesRequestedExpiryDays: z.number().int().min(1).max(365),
  /** A rejected or expired submission's files are deleted after this time (P6-BE-16). */
  rejectedRetentionDays: z.number().int().min(1).max(3_650),
});

/**
 * Emails (decision 0028 section 6). The sender address stays the `EMAIL_FROM` environment variable: Gmail
 * sends only as the account's own address. Staff emails go to each address in their own job.
 */
export const EmailSettingsSchema = z.strictObject({
  senderName: z.string().trim().min(1, 'Enter the sender name.').max(60),
  /** Empty: no Reply-To, replies go to the sender address. */
  replyToAddress: z.union([z.literal(''), EmailSchema]),
  staffNotificationAddresses: z
    .array(EmailSchema)
    .max(10, 'Use at most 10 addresses.')
    .refine(eachOnce, { message: 'Each address may appear once.' }),
});

/** The contact form's inquiry types, in the order the form lists them (keys unique). */
export const ContactSettingsSchema = z.strictObject({
  inquiryTypes: z
    .array(ContactInquiryTypeSchema)
    .min(1, 'Keep at least one inquiry type.')
    .max(20)
    .refine((types) => eachOnce(types.map((type) => type.key)), {
      message: 'Each key may appear once.',
    }),
});

/** A Google Analytics 4 measurement id, such as `G-AB12CD34EF`. */
export const GoogleAnalyticsMeasurementIdSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^G-[A-Z0-9]{4,20}$/, 'Use a measurement id such as G-AB12CD34EF.');

/**
 * Our own analytics (decision 0030 section 4; kyp/backend/analytics.md sections 4, 5 and 8). Off: the
 * website sends nothing and the API drops events. The windows count whole days from the daily summaries;
 * raw events are kept `rawEventRetentionDays`. `googleAnalyticsMeasurementId` is empty unless an admin turns
 * Google Analytics on (it then loads only after consent).
 */
export const AnalyticsSettingsSchema = z
  .strictObject({
    isCollecting: z.boolean(),
    rawEventRetentionDays: z.number().int().min(7).max(730),
    trendingWindowDays: z.number().int().min(1).max(30),
    /** A day's points count half after this many days. */
    trendingHalfLifeDays: z.number().int().min(1).max(30),
    popularWindowDays: z.number().int().min(1).max(365),
    /** A game needs this many visitors in the window to be ranked. */
    minimumVisitors: z.number().int().min(0).max(100_000),
    /** `HOT` goes to this many games by trending score; `0`: no `HOT` badge. */
    hotBadgeTopCount: z.number().int().min(0).max(100),
    /** `TOP` goes to this many games by popularity score; `0`: no `TOP` badge. */
    topBadgeTopCount: z.number().int().min(0).max(100),
    googleAnalyticsMeasurementId: z.union([z.literal(''), GoogleAnalyticsMeasurementIdSchema]),
  })
  .refine((values) => values.trendingHalfLifeDays <= values.trendingWindowDays, {
    message: 'The half-life cannot be longer than the trending window.',
    path: ['trendingHalfLifeDays'],
  });

/**
 * The features an admin can switch off (decision 0030 section 7). Registration and submissions keep their
 * own switches (`registration.isOpen`, `submissions.isOpen`); no flag repeats them.
 */
export const FEATURE_FLAGS = ['ratings', 'favorites', 'gameReports'] as const;
export const FeatureFlagSchema = z.enum(FEATURE_FLAGS);

/**
 * Feature flags: a switched-off feature is hidden on the website and its API routes answer
 * `403 FEATURE_DISABLED`. All on by default.
 */
export const FeaturesSettingsSchema = z.strictObject({
  ratings: z.boolean(),
  favorites: z.boolean(),
  gameReports: z.boolean(),
});

export const SETTINGS_GROUPS = {
  general: GeneralSettingsSchema,
  branding: BrandingSettingsSchema,
  maintenance: MaintenanceSettingsSchema,
  uploads: UploadsSettingsSchema,
  games: GamesSettingsSchema,
  registration: RegistrationSettingsSchema,
  player: PlayerSettingsSchema,
  seo: SeoSettingsSchema,
  ads: AdsSettingsSchema,
  consent: ConsentSettingsSchema,
  submissions: SubmissionsSettingsSchema,
  email: EmailSettingsSchema,
  contact: ContactSettingsSchema,
  analytics: AnalyticsSettingsSchema,
  features: FeaturesSettingsSchema,
} as const;

export type SettingsGroupKey = keyof typeof SETTINGS_GROUPS;
export const SETTINGS_GROUP_KEYS = [
  'general',
  'branding',
  'maintenance',
  'uploads',
  'games',
  'registration',
  'player',
  'seo',
  'ads',
  'consent',
  'submissions',
  'email',
  'contact',
  'analytics',
  'features',
] as const satisfies ReadonlyArray<SettingsGroupKey>;
export const SettingsGroupKeySchema = z.enum(SETTINGS_GROUP_KEYS);

export type GeneralSettings = z.infer<typeof GeneralSettingsSchema>;
export type BrandingSettings = z.infer<typeof BrandingSettingsSchema>;
export type MaintenanceSettings = z.infer<typeof MaintenanceSettingsSchema>;
export type UploadsSettings = z.infer<typeof UploadsSettingsSchema>;
export type GamesSettings = z.infer<typeof GamesSettingsSchema>;
export type RegistrationSettings = z.infer<typeof RegistrationSettingsSchema>;
export type PlayerSettings = z.infer<typeof PlayerSettingsSchema>;
export type SeoSettings = z.infer<typeof SeoSettingsSchema>;
export type SubmissionsSettings = z.infer<typeof SubmissionsSettingsSchema>;
export type EmailSettings = z.infer<typeof EmailSettingsSchema>;
export type ContactSettings = z.infer<typeof ContactSettingsSchema>;
export type PlayerDefaults = z.infer<typeof PlayerDefaultsSchema>;
export type AnalyticsSettings = z.infer<typeof AnalyticsSettingsSchema>;
export type FeatureFlag = z.infer<typeof FeatureFlagSchema>;
export type FeaturesSettings = z.infer<typeof FeaturesSettingsSchema>;
export type SettingsValues<Group extends SettingsGroupKey> = z.infer<
  (typeof SETTINGS_GROUPS)[Group]
>;

/** The values every new install starts with (seeded, and used while a group has never been saved). */
export const SETTINGS_DEFAULTS: { readonly [Group in SettingsGroupKey]: SettingsValues<Group> } = {
  general: {
    siteName: 'Zappyo',
    tagline: 'Free online games you can play in your browser.',
    defaultTheme: 'dark',
    accent: DEFAULT_ACCENT,
  },
  branding: { logoKey: null, iconKey: null, faviconKey: null },
  maintenance: {
    isEnabled: false,
    message: 'Zappyo is getting an update. Please come back in a few minutes.',
    retryAfterSeconds: 10 * MINUTE,
  },
  uploads: {
    maxArchiveBytes: GB,
    maxExtractedBytes: 2 * GB,
    maxFileCount: 20_000,
    maxSingleFileBytes: 500 * MB,
    maxCompressionRatio: 100,
    forbiddenFileExtensions: [
      '.php',
      '.phtml',
      '.asp',
      '.aspx',
      '.jsp',
      '.cgi',
      '.pl',
      '.py',
      '.rb',
      '.sh',
      '.bat',
      '.cmd',
      '.ps1',
      '.exe',
      '.dll',
      '.so',
      '.dylib',
      '.msi',
      '.apk',
      '.jar',
      '.htaccess',
      '.htpasswd',
    ],
    maxMediaBytes: 50 * MB,
    sessionLifetimeHours: 24,
  },
  // Admins add the domains of the sites whose games they may embed (game-pipeline.md section 12).
  games: {
    trustedExternalDomains: [],
    keptInactiveBuilds: 5,
    inactiveBuildMinAgeDays: 7,
    playerDefaults: PLAYER_DEFAULTS,
  },
  registration: { isOpen: false },
  player: { ratingMinimumVotes: 10, progressMaxBytes: PROGRESS_MAX_BYTES },
  // The title patterns the website used in Phase 3 (kyp/frontend/seo.md section 2).
  seo: {
    titleTemplates: {
      home: '{siteName}: {tagline}',
      game: '{title} | {siteName}',
      category: '{title} Games | {siteName}',
      tag: '{title} Games | {siteName}',
      collection: '{title} | {siteName}',
      list: '{title} | {siteName}',
      page: '{title} | {siteName}',
      blogPost: '{title} | {siteName} Blog',
    },
    defaultDescription: '',
    defaultSocialImageKey: null,
    canonicalOrigin: null,
    googleSiteVerification: '',
    bingSiteVerification: '',
    trustedLinkHosts: [],
    categoryMinGamesToIndex: 1,
    tagMinGamesToIndex: 1,
    robotsDisallowedPaths: [],
  },
  // Ads are allowed, but every provider and placement starts off (decision 0027).
  ads: ADS_SETTINGS_DEFAULTS,
  consent: CONSENT_SETTINGS_DEFAULTS,
  // Decision 0028 section 3. A custom adapter needs an admin, so `CUSTOM` is left out.
  submissions: {
    isOpen: true,
    allowedGameTypes: GAME_TYPES.filter((type) => type !== 'CUSTOM'),
    maxZipSizeMb: 500,
    maxImageSizeMb: 5,
    maxScreenshots: 8,
    maxPerEmailPerDay: 3,
    unverifiedExpiryHours: 72,
    changesRequestedExpiryDays: 30,
    rejectedRetentionDays: 90,
  },
  email: { senderName: 'Zappyo', replyToAddress: '', staffNotificationAddresses: [] },
  contact: {
    inquiryTypes: [
      { key: 'GENERAL', label: 'General question' },
      { key: 'GAME_PROBLEM', label: 'A problem with a game' },
      { key: 'ADVERTISING', label: 'Advertising' },
      { key: 'PARTNERSHIP', label: 'Partnerships' },
      { key: 'COPYRIGHT', label: 'Copyright' },
      { key: 'PRIVACY', label: 'Privacy' },
      { key: 'OTHER', label: 'Other' },
    ],
  },
  // Decision 0030 section 4.
  analytics: {
    isCollecting: true,
    rawEventRetentionDays: 90,
    trendingWindowDays: 7,
    trendingHalfLifeDays: 2,
    popularWindowDays: 30,
    minimumVisitors: 5,
    hotBadgeTopCount: 12,
    topBadgeTopCount: 12,
    googleAnalyticsMeasurementId: '',
  },
  // Decision 0030 section 7: every feature on.
  features: { ratings: true, favorites: true, gameReports: true },
};

/**
 * The secret fields of each group (for example a future SMTP password). They are saved encrypted in
 * `site_settings.secret_value_encrypted` and never sent back: the admin panel only sees whether each is set.
 * No Phase 1 group has one.
 */
export const SETTINGS_SECRET_FIELDS: { readonly [Group in SettingsGroupKey]: readonly string[] } = {
  general: [],
  branding: [],
  maintenance: [],
  uploads: [],
  games: [],
  registration: [],
  player: [],
  seo: [],
  ads: [],
  consent: [],
  submissions: [],
  email: [],
  contact: [],
  analytics: [],
  features: [],
};

// ── Admin API ─────────────────────────────────────────────────────────────────────────────────────────

export const SettingsGroupParamsSchema = z.object({ group: SettingsGroupKeySchema });

/** A secret value is never sent back: only whether it is set. */
export const SecretStateSchema = z.object({ isSet: z.boolean() });

/** One group as the admin panel reads it. `updatedAt` is `null` while the group has never been saved. */
export const SettingsGroupSchema = z.object({
  group: z.string(),
  values: z.record(z.string(), z.unknown()),
  secrets: z.record(z.string(), SecretStateSchema),
  updatedAt: z.iso.datetime().nullable(),
});

/**
 * `PUT /v1/admin/settings/{group}`. `values` is checked with the group's schema. In `secrets`, a string
 * sets a secret, `null` clears it and a missing name keeps it. `updatedAt` is the one the form loaded.
 */
export const SaveSettingsBodySchema = z.strictObject({
  values: z.record(z.string(), z.unknown()),
  secrets: z.record(z.string(), z.string().min(1).max(2_000).nullable()).optional(),
  updatedAt: z.iso.datetime().nullable(),
});

export type SettingsGroup = z.infer<typeof SettingsGroupSchema>;
export type SaveSettingsBody = z.infer<typeof SaveSettingsBodySchema>;

// ── Public API ────────────────────────────────────────────────────────────────────────────────────────

/**
 * `GET /v1/settings`: only what the website needs. Built field by field from an allowlist, never by
 * removing secret fields from the stored values.
 */
export const PublicSettingsSchema = z.object({
  siteName: z.string(),
  tagline: z.string(),
  defaultTheme: ThemeSchema,
  /**
   * The accent colour (settings group `general`, P8-BE-16): the website sets it as `data-accent` on `<html>`.
   * An answer saved before this field existed reads as purple, the default.
   */
  accent: AccentSchema.default(DEFAULT_ACCENT),
  branding: z.object({
    logoUrl: z.url().nullable(),
    iconUrl: z.url().nullable(),
    faviconUrl: z.url().nullable(),
  }),
  maintenance: z.object({
    isEnabled: z.boolean(),
    message: z.string(),
    retryAfterSeconds: z.number(),
  }),
  /**
   * The trusted external domains (settings group `games`): the website lets its pages frame them and their
   * subdomains (CSP `frame-src`), so external games can load. The policy header shows them anyway. An
   * answer saved before this field existed (the website's data cache) reads as none: no external frames.
   */
  trustedExternalDomains: z.array(z.string()).default([]),
  /**
   * Whether visitors may create player accounts (settings group `registration`): the website shows Log in and
   * the account pages only when it is on. An answer saved before this field existed reads as off.
   */
  registrationOpen: z.boolean().default(false),
  /**
   * What the website's Content Security Policy must allow for ads (P5-FE-13): the providers whose scripts
   * may load (enabled, ads on, not in test mode) and the consent tool. An answer saved before this field
   * existed reads as none.
   */
  adSources: z
    .object({ providers: z.array(AdProviderKeySchema), consentTool: ConsentToolSchema })
    .default({ providers: [], consentTool: 'NONE' }),
  /**
   * Whether developers may submit games (decision 0028 section 3): the `submissions.isOpen` setting **and** a
   * published `developer-terms` page. The home block and the footer follow it. An answer saved before this
   * field existed reads as closed.
   */
  submissionsOpen: z.boolean().default(false),
  /**
   * Whether the website sends analytics events (`analytics.isCollecting`, decision 0030 section 4). An answer
   * saved before this field existed reads as off: nothing is sent until the settings are read again.
   */
  analyticsCollecting: z.boolean().default(false),
  /**
   * The Google Analytics measurement id (`analytics.googleAnalyticsMeasurementId`), `null` when none is set.
   * The website loads Google Analytics only with an id and the visitor's consent (P7-FE-06).
   */
  googleAnalyticsMeasurementId: z.string().nullable().default(null),
  /**
   * The feature flags (settings group `features`): the website hides a switched-off feature. An answer saved
   * before this field existed reads as every feature on, the flags' own default.
   */
  features: z
    .object({ ratings: z.boolean(), favorites: z.boolean(), gameReports: z.boolean() })
    .default({ ratings: true, favorites: true, gameReports: true }),
});

/** `POST /v1/admin/settings/email/test`: sends `email-settings-test`, by default to the admin's own address. */
export const SendTestEmailBodySchema = z.strictObject({ to: EmailSchema.optional() });
export const TestEmailQueuedSchema = z.object({ queued: z.literal(true) });
export type SendTestEmailBody = z.infer<typeof SendTestEmailBodySchema>;

export type PublicSettings = z.infer<typeof PublicSettingsSchema>;
