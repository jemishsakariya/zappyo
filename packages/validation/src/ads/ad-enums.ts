/**
 * The fixed lists of the advertising system (kyp/frontend/ads-and-consent.md, decision 0027). The
 * database enums in `packages/database/prisma/schema.prisma` hold the same values.
 */
import { z } from 'zod';

/**
 * The providers the code knows, each a seeded `ad_providers` row. `internal_promo` serves our own
 * promotions and direct sponsorships; `test` is not a provider row: test mode uses it in code only.
 */
export const AD_PROVIDER_KEYS = ['internal_promo', 'adsense_display', 'h5_games_ads'] as const;
export const AdProviderKeySchema = z.enum(AD_PROVIDER_KEYS);

/** What an ad is: a box on the page, or an in-game break (decision 0027 point 2). */
export const AD_FORMATS = ['DISPLAY', 'INTERSTITIAL', 'REWARDED'] as const;
export const AdFormatSchema = z.enum(AD_FORMATS);

/** The in-game formats, which a game asks for through the SDK. */
export const IN_GAME_AD_FORMATS = ['INTERSTITIAL', 'REWARDED'] as const;
export const InGameAdFormatSchema = z.enum(IN_GAME_AD_FORMATS);

/** Which formats each provider can serve. A unit of another format is refused. */
export const AD_PROVIDER_FORMATS: { readonly [Key in AdProviderKey]: readonly AdFormat[] } = {
  internal_promo: ['DISPLAY'],
  adsense_display: ['DISPLAY'],
  h5_games_ads: ['INTERSTITIAL', 'REWARDED'],
};

/** Whether a provider fills a placement through ad units (`internal_promo` fills through campaigns). */
export const AD_PROVIDER_USES_UNITS: { readonly [Key in AdProviderKey]: boolean } = {
  internal_promo: false,
  adsense_display: true,
  h5_games_ads: true,
};

/** True when the provider can serve that format. */
export function providerSupportsFormat(provider: AdProviderKey, format: AdFormat): boolean {
  return AD_PROVIDER_FORMATS[provider].includes(format);
}

/**
 * The device classes of the website: phones below the `tablet` breakpoint (640px) and everything wider.
 * The website applies them with CSS, never on the server (decision 0027 point 6).
 */
export const AD_DEVICES = ['DESKTOP', 'PHONE'] as const;
export const AdDeviceSchema = z.enum(AD_DEVICES);

/** The page types a placement may show on (decision 0027 point 4). */
export const AD_PAGE_TYPES = [
  'home',
  'category',
  'tag',
  'collection',
  'games_list',
  'search',
  'game',
  'blog_list',
  'blog_post',
] as const;
export const AdPageTypeSchema = z.enum(AD_PAGE_TYPES);

/** A house promotion or a paid direct sponsorship; both are served by `internal_promo`. */
export const AD_CAMPAIGN_KINDS = ['PROMO', 'SPONSOR'] as const;
export const AdCampaignKindSchema = z.enum(AD_CAMPAIGN_KINDS);

/** What the last configuration check of a provider found. */
export const AD_CONNECTION_STATUSES = ['NOT_CHECKED', 'OK', 'PROBLEM'] as const;
export const AdConnectionStatusSchema = z.enum(AD_CONNECTION_STATUSES);

export type AdProviderKey = z.infer<typeof AdProviderKeySchema>;
export type AdFormat = z.infer<typeof AdFormatSchema>;
export type InGameAdFormat = z.infer<typeof InGameAdFormatSchema>;
export type AdDevice = z.infer<typeof AdDeviceSchema>;
export type AdPageType = z.infer<typeof AdPageTypeSchema>;
export type AdCampaignKind = z.infer<typeof AdCampaignKindSchema>;
export type AdConnectionStatus = z.infer<typeof AdConnectionStatusSchema>;

// ── System placements ─────────────────────────────────────────────────────────────────────────────────

export type AdSizePair = {
  desktop: { width: number; height: number };
  phone: { width: number; height: number };
};

export type SystemAdPlacement = {
  key: string;
  name: string;
  description: string;
  /** The page types the website draws it on; an admin may narrow them, never widen. */
  pageTypes: readonly AdPageType[];
  sizes: AdSizePair;
};

const LEADERBOARD: AdSizePair = {
  desktop: { width: 728, height: 90 },
  phone: { width: 320, height: 100 },
};

/**
 * The six placements the website draws by name (decision 0027 point 3). Seeded off; never deleted.
 * Sizes are the prototype's (kyp/frontend/ads-and-consent.md section 2).
 */
export const SYSTEM_AD_PLACEMENTS: readonly SystemAdPlacement[] = [
  {
    key: 'home_leaderboard',
    name: 'Homepage leaderboard',
    description: 'Between homepage sections, where the homepage layout puts its ad section.',
    pageTypes: ['home'],
    sizes: LEADERBOARD,
  },
  {
    key: 'category_infeed',
    name: 'List in-feed',
    description: 'Under the game grid of list pages with more than six games.',
    pageTypes: ['category', 'tag', 'collection', 'games_list', 'search'],
    sizes: { desktop: { width: 970, height: 90 }, phone: { width: 300, height: 250 } },
  },
  {
    key: 'game_below_player',
    name: 'Below the player',
    description: 'Under the game player on game pages.',
    pageTypes: ['game'],
    sizes: LEADERBOARD,
  },
  {
    key: 'game_sidebar',
    name: 'Game sidebar',
    description: 'Top of the side column on game pages; below the game details on phones.',
    pageTypes: ['game'],
    sizes: { desktop: { width: 300, height: 250 }, phone: { width: 300, height: 250 } },
  },
  {
    key: 'blog_list_infeed',
    name: 'Blog list',
    description: 'Under the post list of the blog and its category pages.',
    pageTypes: ['blog_list'],
    sizes: LEADERBOARD,
  },
  {
    key: 'blog_post_bottom',
    name: 'Blog post',
    description: 'Under the text of a blog post.',
    pageTypes: ['blog_post'],
    sizes: LEADERBOARD,
  },
];

export const SYSTEM_AD_PLACEMENT_KEYS = SYSTEM_AD_PLACEMENTS.map((placement) => placement.key);

/** The system placement of that key, or `null`. */
export function systemPlacementOf(key: string): SystemAdPlacement | null {
  return SYSTEM_AD_PLACEMENTS.find((placement) => placement.key === key) ?? null;
}

/** Placements an admin adds show only on the homepage, through an `AD_SLOT` section. */
export const CUSTOM_PLACEMENT_PAGE_TYPES: readonly AdPageType[] = ['home'];
