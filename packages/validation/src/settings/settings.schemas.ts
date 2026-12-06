/**
 * Settings groups (kyp/backend/api-design.md, settings). One Zod schema and one default per group; the API
 * stores a group as one row of `site_settings`. To add a group: add its schema and defaults here, add it
 * to `SETTINGS_GROUPS`, and seed it (the seed reads `SETTINGS_DEFAULTS`).
 *
 * Phase 1 ships `general`, `branding` and `maintenance`. File settings hold storage keys, never URLs: the
 * API turns them into URLs when it answers.
 */
import { z } from 'zod';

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

export const SETTINGS_GROUPS = {
  general: GeneralSettingsSchema,
  branding: BrandingSettingsSchema,
  maintenance: MaintenanceSettingsSchema,
} as const;

export type SettingsGroupKey = keyof typeof SETTINGS_GROUPS;
export const SETTINGS_GROUP_KEYS = [
  'general',
  'branding',
  'maintenance',
] as const satisfies ReadonlyArray<SettingsGroupKey>;
export const SettingsGroupKeySchema = z.enum(SETTINGS_GROUP_KEYS);

export type GeneralSettings = z.infer<typeof GeneralSettingsSchema>;
export type BrandingSettings = z.infer<typeof BrandingSettingsSchema>;
export type MaintenanceSettings = z.infer<typeof MaintenanceSettingsSchema>;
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
});

export type PublicSettings = z.infer<typeof PublicSettingsSchema>;
