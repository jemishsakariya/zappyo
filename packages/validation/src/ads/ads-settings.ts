/**
 * The `ads` and `consent` settings groups (P5-BE-06; decision 0027 point 9) and the admin routes that save
 * them (`/v1/admin/ads/...` with `ads.manage`, as decision 0026 does for SEO).
 */
import { z } from 'zod';

import { ADS_TXT_MAX_LENGTH } from './ads-txt.js';

/** The shortest gap between two interstitials an admin may set, in seconds. */
export const INTERSTITIAL_MIN_GAP_SECONDS = 60;
/** The most interstitials in one visit an admin may allow. */
export const INTERSTITIAL_MAX_PER_SESSION_LIMIT = 20;

export const AdsSettingsSchema = z.strictObject({
  /** The emergency switch: `false` removes every ad from the site (decision 0027, section 7 of ads-and-consent.md). */
  adsEnabled: z.boolean(),
  /** Why ads were last switched off, for the overview. Empty while they are on. */
  offReason: z.string().trim().max(500),
  /** Test mode: every slot and ad break uses the `test` provider; never real ads. */
  testMode: z.boolean(),
  /** The shortest gap between two interstitials, in seconds. */
  interstitialMinSeconds: z
    .number()
    .int()
    .min(
      INTERSTITIAL_MIN_GAP_SECONDS,
      `Leave at least ${String(INTERSTITIAL_MIN_GAP_SECONDS)} seconds between interstitials.`,
    )
    .max(24 * 60 * 60),
  /** The most interstitials in one visit. */
  interstitialMaxPerSession: z.number().int().min(1).max(INTERSTITIAL_MAX_PER_SESSION_LIMIT),
  /** An interstitial after Play and before the game loads. */
  preGameAdsEnabled: z.boolean(),
  /** Interstitials and rewarded ads the game asks for at its natural breaks. */
  midGameAdsEnabled: z.boolean(),
  /** The text of `/ads.txt` (saved through its own route). */
  adsTxt: z.string().max(ADS_TXT_MAX_LENGTH),
});

/**
 * The consent tools the website has an adapter for. `NONE` while no tool is chosen; `COOKIEBOT` is the
 * owner's choice (2026-12-19, P8-BE-18); `STUB` is Zappyo's own test banner for development and tests: it
 * is not certified.
 */
export const CONSENT_TOOLS = ['NONE', 'COOKIEBOT', 'STUB'] as const;
export const ConsentToolSchema = z.enum(CONSENT_TOOLS);

/** What provider ads do while consent is needed and not given. */
export const WITHOUT_CONSENT_BEHAVIOURS = ['NON_PERSONALISED', 'NO_PROVIDER_ADS'] as const;
export const WithoutConsentSchema = z.enum(WITHOUT_CONSENT_BEHAVIOURS);

/** A consent tool's public id (for example a site id), as the tool shows it. */
export const ConsentToolIdSchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9_-]{1,100}$/, 'Use the id as the consent tool shows it.');

/**
 * Cookiebot's Domain Group ID: the `data-cbid` of its script, a UUID such as
 * `00000000-0000-0000-0000-000000000000` (any version: Cookiebot does not say which it makes).
 */
export const CookiebotDomainGroupIdSchema = z.guid(
  'Enter the Domain Group ID as Cookiebot shows it, like 12345678-90ab-cdef-1234-567890abcdef.',
);

/** The message for Cookiebot chosen without its id. */
export const COOKIEBOT_ID_REQUIRED_MESSAGE =
  'Enter the Domain Group ID Cookiebot gave this website.';

/** Cookiebot cannot load without its Domain Group ID, so choosing it needs a valid one. */
function checkToolId(
  values: { tool: ConsentTool; toolId: string | null },
  context: z.RefinementCtx,
): void {
  if (values.tool !== 'COOKIEBOT') {
    return;
  }
  if (values.toolId === null || values.toolId === '') {
    context.addIssue({ code: 'custom', path: ['toolId'], message: COOKIEBOT_ID_REQUIRED_MESSAGE });
    return;
  }
  const checked = CookiebotDomainGroupIdSchema.safeParse(values.toolId);
  if (!checked.success) {
    context.addIssue({
      code: 'custom',
      path: ['toolId'],
      message: checked.error.issues[0]?.message ?? COOKIEBOT_ID_REQUIRED_MESSAGE,
    });
  }
}

/** The fields of the `consent` group, before the rule that ties the id to the tool. */
const ConsentSettingsFieldsSchema = z.strictObject({
  /** Ask before personalised ads and analytics. The tool decides by region where it can. */
  requireConsent: z.boolean(),
  tool: ConsentToolSchema,
  /** The tool's public id: Cookiebot's Domain Group ID with `COOKIEBOT` (required there). */
  toolId: ConsentToolIdSchema.nullable(),
  withoutConsent: WithoutConsentSchema,
});

/** The `consent` settings group. Cookiebot needs its Domain Group ID (`checkToolId`). */
export const ConsentSettingsSchema = ConsentSettingsFieldsSchema.superRefine(checkToolId);

export const ADS_SETTINGS_DEFAULTS: z.infer<typeof AdsSettingsSchema> = {
  adsEnabled: true,
  offReason: '',
  testMode: false,
  interstitialMinSeconds: 180,
  interstitialMaxPerSession: 6,
  preGameAdsEnabled: false,
  midGameAdsEnabled: true,
  adsTxt: '',
};

export const CONSENT_SETTINGS_DEFAULTS: z.infer<typeof ConsentSettingsSchema> = {
  requireConsent: true,
  tool: 'NONE',
  toolId: null,
  withoutConsent: 'NO_PROVIDER_ADS',
};

// ── Admin API ─────────────────────────────────────────────────────────────────────────────────────────

/** `GET /v1/admin/ads/settings`: the ad rules (without the switch and `ads.txt`, which have their own routes). */
export const AdminAdsSettingsSchema = z.object({
  testMode: z.boolean(),
  interstitialMinSeconds: z.number().int(),
  interstitialMaxPerSession: z.number().int(),
  preGameAdsEnabled: z.boolean(),
  midGameAdsEnabled: z.boolean(),
  updatedAt: z.iso.datetime().nullable(),
});

/** `PUT /v1/admin/ads/settings`. `updatedAt` is the one the form loaded. */
export const SaveAdsSettingsBodySchema = AdsSettingsSchema.pick({
  testMode: true,
  interstitialMinSeconds: true,
  interstitialMaxPerSession: true,
  preGameAdsEnabled: true,
  midGameAdsEnabled: true,
}).extend({ updatedAt: z.iso.datetime().nullable() });

/** `PUT /v1/admin/ads/switch`: the emergency switch. A reason is always given, and audited. */
export const AdsSwitchBodySchema = z.strictObject({
  adsEnabled: z.boolean(),
  reason: z.string().trim().min(3, 'Give the reason in a few words.').max(500),
});

/**
 * `GET /v1/admin/ads/status`: what every admin's top bar shows (the Ads off and Test mode chips). Any
 * signed-in admin may read it: it is not secret and every screen shows it.
 */
export const AdsStatusSchema = z.object({
  adsEnabled: z.boolean(),
  testMode: z.boolean(),
  offReason: z.string(),
});

/** `GET /v1/admin/ads/consent`. */
export const AdminConsentSettingsSchema = ConsentSettingsFieldsSchema.extend({
  updatedAt: z.iso.datetime().nullable(),
});

/** `PUT /v1/admin/ads/consent`. Cookiebot needs its Domain Group ID, as in the group itself. */
export const SaveConsentSettingsBodySchema = ConsentSettingsFieldsSchema.extend({
  updatedAt: z.iso.datetime().nullable(),
}).superRefine(checkToolId);

/** `GET /v1/admin/ads/overview`: the counts of the overview screen. */
export const AdsOverviewSchema = z.object({
  status: AdsStatusSchema,
  providers: z.array(
    z.object({
      key: z.string(),
      name: z.string(),
      isEnabled: z.boolean(),
      needsApproval: z.boolean(),
      connectionStatus: z.string(),
    }),
  ),
  placements: z.object({ total: z.number().int(), enabled: z.number().int() }),
  runningCampaigns: z.number().int(),
  consentTool: ConsentToolSchema,
});

export type AdsSettings = z.infer<typeof AdsSettingsSchema>;
export type ConsentSettings = z.infer<typeof ConsentSettingsSchema>;
export type ConsentTool = z.infer<typeof ConsentToolSchema>;
export type WithoutConsent = z.infer<typeof WithoutConsentSchema>;
export type AdminAdsSettings = z.infer<typeof AdminAdsSettingsSchema>;
export type SaveAdsSettingsBody = z.infer<typeof SaveAdsSettingsBodySchema>;
export type AdsSwitchBody = z.infer<typeof AdsSwitchBodySchema>;
export type AdsStatus = z.infer<typeof AdsStatusSchema>;
export type AdminConsentSettings = z.infer<typeof AdminConsentSettingsSchema>;
export type SaveConsentSettingsBody = z.infer<typeof SaveConsentSettingsBodySchema>;
export type AdsOverview = z.infer<typeof AdsOverviewSchema>;
