/**
 * How the tab arrived (`entry` of the event batch, BE-0030): the referrer's host and the campaign of the
 * first page. Read once when the page starts and kept in memory with the tab id, because later pages are
 * client navigations: the API reads the traffic source of every event from it. Never the full referrer and
 * never another query value.
 */
import { CampaignValueSchema, ReferrerHostSchema, type AnalyticsEntry } from '@zappyo/validation';

/** What the first page knows: `document.referrer`, `location.search` and our own host. */
export interface ArrivalFacts {
  readonly referrer: string;
  readonly search: string;
  /** `location.hostname`: a referrer from our own site is not an arrival from elsewhere. */
  readonly ownHost: string;
}

/** The host of an address, lower-cased and checked, or `null` (empty, not an address, not a host). */
export function hostOf(address: string): string | null {
  if (address === '') {
    return null;
  }
  try {
    const checked = ReferrerHostSchema.safeParse(new URL(address).hostname);
    return checked.success ? checked.data : null;
  } catch {
    // Not an address: no host to give.
    return null;
  }
}

function campaignValue(query: URLSearchParams, name: string): string | null {
  const value = query.get(name);
  if (value === null) {
    return null;
  }
  const checked = CampaignValueSchema.safeParse(value);
  return checked.success ? checked.data : null;
}

/**
 * The arrival of this tab, or `null` for a direct visit (no outside referrer and no campaign). Every value
 * is checked here with the batch's own schema, so a strange `utm_source` can never cost the batch.
 */
export function arrivalEntryOf(facts: ArrivalFacts): AnalyticsEntry | null {
  const referrerHost = hostOf(facts.referrer);
  const query = new URLSearchParams(facts.search);
  const entry: AnalyticsEntry = {
    referrerHost: referrerHost === facts.ownHost.toLowerCase() ? null : referrerHost,
    campaignSource: campaignValue(query, 'utm_source'),
    campaignMedium: campaignValue(query, 'utm_medium'),
  };
  const isDirect =
    entry.referrerHost === null && entry.campaignSource === null && entry.campaignMedium === null;
  return isDirect ? null : entry;
}
