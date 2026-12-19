import {
  AD_DEVICES,
  AD_PAGE_TYPES,
  AD_PROVIDER_NAMES,
  type AdCampaignKind,
  type AdDevice,
  type AdFormat,
  type AdPageType,
  type AdPlacementSizes,
  type AdProviderKey,
  type ConsentTool,
} from '@zappyo/validation';

import type { FieldOption } from '@/components/form';

/*
 * The words the advertising screens use for the shared ad values (decision 0027). A `Record` over each
 * type makes TypeScript refuse a value without a label.
 */

export const PAGE_TYPE_LABELS: Record<AdPageType, string> = {
  home: 'Homepage',
  category: 'Category pages',
  tag: 'Tag pages',
  collection: 'Collection pages',
  games_list: 'Game lists (New, Popular)',
  search: 'Search results',
  game: 'Game pages',
  blog_list: 'Blog lists',
  blog_post: 'Blog posts',
};

export const DEVICE_LABELS: Record<AdDevice, string> = {
  DESKTOP: 'Tablets and computers',
  PHONE: 'Phones',
};

export const FORMAT_LABELS: Record<AdFormat, string> = {
  DISPLAY: 'Display (a box on the page)',
  INTERSTITIAL: 'Interstitial (between levels)',
  REWARDED: 'Rewarded (the player chooses to watch)',
};

/** Short names for tables. */
export const FORMAT_SHORT_LABELS: Record<AdFormat, string> = {
  DISPLAY: 'Display',
  INTERSTITIAL: 'Interstitial',
  REWARDED: 'Rewarded',
};

export const CAMPAIGN_KIND_LABELS: Record<AdCampaignKind, string> = {
  PROMO: 'Our own promotion',
  SPONSOR: 'Direct sponsorship',
};

/** The name of a provider, as the panel shows it everywhere. */
export function providerName(key: AdProviderKey): string {
  return AD_PROVIDER_NAMES[key];
}

/** "Homepage, Game pages": a list of page types in the shared order. */
export function pageTypesText(pageTypes: readonly AdPageType[]): string {
  return AD_PAGE_TYPES.filter((type) => pageTypes.includes(type))
    .map((type) => PAGE_TYPE_LABELS[type])
    .join(', ');
}

/** "Phones" or "Tablets and computers, Phones". */
export function devicesText(devices: readonly AdDevice[]): string {
  return AD_DEVICES.filter((device) => devices.includes(device))
    .map((device) => DEVICE_LABELS[device])
    .join(', ');
}

/** "728 × 90 · phones 320 × 100". */
export function sizesText(sizes: AdPlacementSizes): string {
  const { desktop, phone } = sizes;
  return `${desktop.width} × ${desktop.height} · phones ${phone.width} × ${phone.height}`;
}

export const DEVICE_OPTIONS: readonly FieldOption[] = AD_DEVICES.map((device) => ({
  value: device,
  label: DEVICE_LABELS[device],
}));

/** The page types a placement may choose from, in the shared order. */
export function pageTypeOptions(allowed: readonly AdPageType[]): FieldOption[] {
  return AD_PAGE_TYPES.filter((type) => allowed.includes(type)).map((type) => ({
    value: type,
    label: PAGE_TYPE_LABELS[type],
  }));
}

/** The consent tools, as the overview and the consent screen name them (decision 0027 point 9). */
export const CONSENT_TOOL_LABELS: Record<ConsentTool, string> = {
  NONE: 'No consent tool yet',
  COOKIEBOT: 'Cookiebot',
  STUB: 'Test banner (development only, not Google-certified)',
};
