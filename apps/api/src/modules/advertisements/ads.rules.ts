/**
 * The advertising rules that need no database (kyp/backend/plans/phase-5-advertising.md, P5-BE-02 to
 * P5-BE-04; decision 0027): reading a provider's stored public values, what `test-connection` can check
 * without the provider's API, which page types a placement may show on, and which ad units a provider may
 * have.
 */
import {
  AD_PROVIDER_PUBLIC_CONFIG,
  AD_PROVIDER_PUBLIC_DEFAULTS,
  AD_PROVIDER_USES_UNITS,
  AdsenseSlotIdSchema,
  CUSTOM_PLACEMENT_PAGE_TYPES,
  googleAdsTxtLine,
  providerSupportsFormat,
  systemPlacementOf,
  type AdConnectionStatus,
  type AdFormat,
  type AdPageType,
  type AdProviderKey,
} from '@zappyo/validation';
import { z } from 'zod';

const StoredObjectSchema = z.record(z.string(), z.unknown());
const OptionalTextSchema = z.string().min(1).nullable().catch(null);

/**
 * A provider's public values as stored, on top of its defaults, so a field added later reads as its
 * default. Stored values that no longer pass the provider's schema read as the defaults: a broken row can
 * never reach the website.
 */
export function storedPublicConfigOf(
  provider: AdProviderKey,
  stored: unknown,
): Record<string, unknown> {
  const defaults = AD_PROVIDER_PUBLIC_DEFAULTS[provider];
  const values = StoredObjectSchema.safeParse(stored);
  const parsed = AD_PROVIDER_PUBLIC_CONFIG[provider].safeParse({
    ...defaults,
    ...(values.success ? values.data : {}),
  });
  return parsed.success ? parsed.data : { ...defaults };
}

/** The Google publisher id in a provider's public values, or `null`. */
export function publisherIdOf(publicConfig: Readonly<Record<string, unknown>>): string | null {
  return OptionalTextSchema.parse(publicConfig['publisherId'] ?? null);
}

/** The H5 Games Ads custom channel in a provider's public values, or `null`. */
export function adChannelIdOf(publicConfig: Readonly<Record<string, unknown>>): string | null {
  return OptionalTextSchema.parse(publicConfig['adChannelId'] ?? null);
}

/** The fields of an `ads.txt` data line that identify it: domain, account id and relationship. */
function lineIdentityOf(line: string): string | null {
  const content = line.split('#')[0]?.trim() ?? '';
  const fields = content.split(',').map((field) => field.trim().toLowerCase());
  if (fields.length < 3) {
    return null;
  }
  return fields.slice(0, 3).join(',');
}

/** True when `adsTxt` holds `line` (same domain, account id and relationship; spaces and case aside). */
export function adsTxtHasLine(adsTxt: string, line: string): boolean {
  const wanted = lineIdentityOf(line);
  return wanted !== null && adsTxt.split(/\r?\n/).some((each) => lineIdentityOf(each) === wanted);
}

export interface ProviderCheck {
  status: Exclude<AdConnectionStatus, 'NOT_CHECKED'>;
  message: string;
}

/**
 * What `test-connection` can check without the provider's API (P5-BE-02): the ids are present and, for
 * AdSense display ads, the saved `ads.txt` holds Google's line for the publisher id. Whether Google has
 * approved the site cannot be checked here.
 */
export function checkProvider(
  provider: AdProviderKey,
  publicConfig: Readonly<Record<string, unknown>>,
  adsTxt: string,
): ProviderCheck {
  if (provider === 'internal_promo') {
    return { status: 'OK', message: 'Internal promotions need no outside account.' };
  }
  const publisherId = publisherIdOf(publicConfig);
  if (publisherId === null) {
    return { status: 'PROBLEM', message: 'Enter the publisher id first.' };
  }
  if (provider === 'adsense_display') {
    const line = googleAdsTxtLine(publisherId);
    if (!adsTxtHasLine(adsTxt, line)) {
      return {
        status: 'PROBLEM',
        message: `ads.txt does not hold Google's line for this publisher id. Add: ${line}`,
      };
    }
    return {
      status: 'OK',
      message:
        "The publisher id is set and ads.txt holds Google's line. Whether Google has approved the site cannot be checked here.",
    };
  }
  return {
    status: 'OK',
    message:
      'The publisher id is set. Whether Google has approved the site for H5 Games Ads cannot be checked here.',
  };
}

/** The page types a placement may show on: a system placement's own list; `home` for the others. */
export function allowedPageTypesOf(key: string, isSystem: boolean): readonly AdPageType[] {
  const system = isSystem ? systemPlacementOf(key) : null;
  return system === null ? CUSTOM_PLACEMENT_PAGE_TYPES : system.pageTypes;
}

/** The page types in `wanted` the placement may not show on (empty when all are allowed). */
export function pageTypesNotAllowed(
  key: string,
  isSystem: boolean,
  wanted: readonly AdPageType[],
): AdPageType[] {
  const allowed = allowedPageTypesOf(key, isSystem);
  return wanted.filter((pageType) => !allowed.includes(pageType));
}

/** A placement shows display ads, so only a provider that serves `DISPLAY` may fill it. */
export function canFillPlacement(provider: AdProviderKey): boolean {
  return providerSupportsFormat(provider, 'DISPLAY');
}

export interface UnitProblem {
  path: string;
  message: string;
}

/**
 * What is wrong with an ad unit for its provider, or `null` (P5-BE-04): the provider must use units and
 * serve the format; an AdSense unit needs its 10-digit id; H5 Games Ads units have no id of their own; only
 * a display unit links to a placement.
 */
export function unitProblemOf(unit: {
  provider: AdProviderKey;
  format: AdFormat;
  providerUnitId: string;
  hasPlacement: boolean;
}): UnitProblem | null {
  if (!AD_PROVIDER_USES_UNITS[unit.provider]) {
    return {
      path: 'provider',
      message: 'Internal promotions have no ad units: they show campaigns.',
    };
  }
  if (!providerSupportsFormat(unit.provider, unit.format)) {
    return { path: 'format', message: 'This provider does not serve this format.' };
  }
  if (unit.provider === 'adsense_display') {
    const parsed = AdsenseSlotIdSchema.safeParse(unit.providerUnitId);
    if (!parsed.success) {
      return {
        path: 'providerUnitId',
        message: parsed.error.issues[0]?.message ?? 'Use the ad unit id as AdSense shows it.',
      };
    }
  }
  if (unit.provider === 'h5_games_ads' && unit.providerUnitId !== '') {
    return {
      path: 'providerUnitId',
      message: 'H5 Games Ads units have no unit id: leave it empty.',
    };
  }
  if (unit.hasPlacement && unit.format !== 'DISPLAY') {
    return { path: 'placementId', message: 'Only a display unit can fill a placement.' };
  }
  return null;
}
