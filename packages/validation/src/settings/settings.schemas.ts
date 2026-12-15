/**
 * Settings groups (kyp/backend/api-design.md, settings). One Zod schema and one default per group; the API
 * stores a group as one row of `site_settings`. To add a group: add its schema and defaults here, add it
 * to `SETTINGS_GROUPS`, and seed it (the seed reads `SETTINGS_DEFAULTS`).
 *
 * Phase 1 ships `general`, `branding` and `maintenance`; Phase 2 adds `uploads` and `games`; Phase 3 adds
 * `registration` and `player`. File settings
 * hold storage keys, never URLs: the API turns them into URLs when it answers.
 */
import { z } from 'zod';

import {
  PROGRESS_MAX_BYTES,
  PROGRESS_MIN_LIMIT_BYTES,
} from '../player-library/progress.schemas.js';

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

export const GeneralSettingsSchema = z.strictObject({
  siteName: z.string().trim().min(1, 'Enter the site name.').max(60),
  /** One short line, used in the footer and as the default description. */
  tagline: z.string().trim().max(160),
  /** The theme a first-time visitor sees (dark at launch). */
  defaultTheme: ThemeSchema,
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

export const SETTINGS_GROUPS = {
  general: GeneralSettingsSchema,
  branding: BrandingSettingsSchema,
  maintenance: MaintenanceSettingsSchema,
  uploads: UploadsSettingsSchema,
  games: GamesSettingsSchema,
  registration: RegistrationSettingsSchema,
  player: PlayerSettingsSchema,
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
] as const satisfies ReadonlyArray<SettingsGroupKey>;
export const SettingsGroupKeySchema = z.enum(SETTINGS_GROUP_KEYS);

export type GeneralSettings = z.infer<typeof GeneralSettingsSchema>;
export type BrandingSettings = z.infer<typeof BrandingSettingsSchema>;
export type MaintenanceSettings = z.infer<typeof MaintenanceSettingsSchema>;
export type UploadsSettings = z.infer<typeof UploadsSettingsSchema>;
export type GamesSettings = z.infer<typeof GamesSettingsSchema>;
export type RegistrationSettings = z.infer<typeof RegistrationSettingsSchema>;
export type PlayerSettings = z.infer<typeof PlayerSettingsSchema>;
export type SettingsValues<Group extends SettingsGroupKey> = z.infer<
  (typeof SETTINGS_GROUPS)[Group]
>;

/** The values every new install starts with (seeded, and used while a group has never been saved). */
export const SETTINGS_DEFAULTS: { readonly [Group in SettingsGroupKey]: SettingsValues<Group> } = {
  general: {
    siteName: 'Zappyo',
    tagline: 'Free online games you can play in your browser.',
    defaultTheme: 'dark',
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
  games: { trustedExternalDomains: [], keptInactiveBuilds: 5, inactiveBuildMinAgeDays: 7 },
  registration: { isOpen: false },
  player: { ratingMinimumVotes: 10, progressMaxBytes: PROGRESS_MAX_BYTES },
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
});

export type PublicSettings = z.infer<typeof PublicSettingsSchema>;
