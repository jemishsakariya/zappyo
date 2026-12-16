/**
 * Which internal promotion a placement shows (decision 0027 points 3, 5 and 10). The configuration lists
 * every campaign that has not ended; the website applies the dates when it draws the page, so a cached
 * configuration never shows a campaign outside its dates.
 */
import type { PublicAdCampaign } from '@zappyo/validation';

/** True while the campaign runs at `now`: from its start, until (not at) its end. */
export function isCampaignRunning(campaign: PublicAdCampaign, now: Date): boolean {
  const time = now.getTime();
  if (Date.parse(campaign.startsAt) > time) {
    return false;
  }
  return campaign.endsAt === null || time < Date.parse(campaign.endsAt);
}

/**
 * The running campaign of highest priority at `now`, or `null`. Between equal priorities the one that
 * started last wins (the newest offer), then the id, so the choice is the same on every server.
 */
export function pickRunningCampaign(
  campaigns: readonly PublicAdCampaign[],
  now: Date,
): PublicAdCampaign | null {
  const running = campaigns.filter((campaign) => isCampaignRunning(campaign, now));
  const ordered = running.toSorted(
    (first, second) =>
      second.priority - first.priority ||
      Date.parse(second.startsAt) - Date.parse(first.startsAt) ||
      first.id.localeCompare(second.id),
  );
  return ordered[0] ?? null;
}

/** How a campaign link opens: in this tab for a path on our site, in a new one for another site. */
export type CampaignLink =
  | { readonly kind: 'internal'; readonly href: string }
  | { readonly kind: 'external'; readonly href: string };

/**
 * The campaign's target as a safe link, or `null`: only an `https://` address or a path on this site
 * (one `/`, not `//`, which would be another host) is ever a link (decision 0027 point 10).
 */
export function campaignLinkOf(targetUrl: string): CampaignLink | null {
  if (targetUrl.startsWith('/') && !targetUrl.startsWith('//') && !targetUrl.includes('\\')) {
    return { kind: 'internal', href: targetUrl };
  }
  let url: URL;
  try {
    url = new URL(targetUrl);
  } catch {
    return null;
  }
  return url.protocol === 'https:' ? { kind: 'external', href: url.href } : null;
}
