/** Shared fakes of the ad provider tests: a fresh page, slot and break requests, and campaigns. */
import type { PublicAdCampaign } from '@zappyo/validation';

import { FULL_CONSENT } from './consent.js';
import type { AdBreakRequest, DisplaySlotRequest } from './types.js';

/** A page of its own (an iframe's document), so each test starts with no script and no ad queue. */
export function freshPage(): { document: Document; window: Window; box: HTMLElement } {
  const frame = document.createElement('iframe');
  document.body.append(frame);
  const page = frame.contentDocument;
  const view = frame.contentWindow;
  if (page === null || view === null) {
    throw new Error('jsdom gave the frame no document.');
  }
  const box = page.createElement('div');
  page.body.append(box);
  return { document: page, window: view, box };
}

export const NOW = new Date('2026-12-16T12:00:00.000Z');

/** A display request for `game_below_player` with everything allowed. */
export function slotRequest(changes: Partial<DisplaySlotRequest> = {}): DisplaySlotRequest {
  return {
    placementKey: 'game_below_player',
    width: 728,
    height: 90,
    unitId: '1234567890',
    campaigns: [],
    now: NOW,
    consent: FULL_CONSENT,
    childDirected: false,
    testMode: false,
    ...changes,
  };
}

/** A mid-game interstitial with everything allowed. */
export function breakRequest(changes: Partial<AdBreakRequest> = {}): AdBreakRequest {
  return {
    format: 'INTERSTITIAL',
    moment: 'mid-game',
    gameSlug: 'star-catcher',
    consent: FULL_CONSENT,
    childDirected: false,
    testMode: false,
    ...changes,
  };
}

/** A running promotion with an image and a link to a page of the site. */
export function campaign(changes: Partial<PublicAdCampaign> = {}): PublicAdCampaign {
  return {
    id: 'campaign-1',
    kind: 'PROMO',
    imageUrl: 'https://media.zappyo.test/promo.webp',
    imageWidth: 728,
    imageHeight: 90,
    altText: 'Play the new puzzle games',
    targetUrl: '/category/puzzle',
    startsAt: '2026-12-01T00:00:00.000Z',
    endsAt: '2026-12-31T00:00:00.000Z',
    priority: 0,
    ...changes,
  };
}
