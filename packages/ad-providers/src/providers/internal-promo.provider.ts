/**
 * `internal_promo` (P5-FE-02): our own promotions and direct sponsorships, drawn from campaign data as an
 * image with a link. It loads no third-party code and tracks nothing, so it needs no consent (decision 0027
 * point 9) and works without any outside approval.
 *
 * - The running campaign of highest priority at the slot's `now` is drawn; none running is `unfilled`.
 * - A campaign without a usable image or link is `unfilled`, never a broken box; so is an image that fails
 *   to load (the slot is `filled` once the image has loaded).
 * - A link to another site opens in a new tab with `rel="sponsored noopener noreferrer"`; a path on our
 *   site stays in this tab.
 * - The image fills the reserved box without being cropped or stretched (`object-fit: contain`).
 * - An image address must be `https://`, or on one of the site's own media origins given at creation (the
 *   media host is plain `http://` in local development and the end-to-end tests).
 */
import { InternalPromoPublicConfigSchema, type PublicAdCampaign } from '@zappyo/validation';

import { campaignLinkOf, pickRunningCampaign, type CampaignLink } from '../campaigns.js';
import type { AdProviderAdapter, DisplayFillResult, DisplaySlotRequest } from '../types.js';

/** The `rel` of a link to another site: a paid or promoted link that passes nothing to the target. */
export const EXTERNAL_PROMO_REL = 'sponsored noopener noreferrer';

/** Marks what the adapter drew, so `clear` removes only that. */
const PROMO_ATTRIBUTE = 'data-internal-promo';

/** An image address the browser may load: `https://`, or on one of the site's own media origins. */
function isSafeImageUrl(imageUrl: string, mediaOrigins: readonly string[]): boolean {
  try {
    const url = new URL(imageUrl);
    return url.protocol === 'https:' || mediaOrigins.includes(url.origin);
  } catch {
    return false;
  }
}

export interface InternalPromoOptions {
  /**
   * The origins of the site's own media host (`STORAGE_MEDIA_PUBLIC_BASE_URL`), whose images may be used
   * whatever their scheme. The website's CSP already allows them in `img-src`.
   */
  readonly mediaOrigins?: readonly string[];
}

/** The link with its image, sized to the reserved box. */
function drawPromo(
  document: Document,
  campaign: PublicAdCampaign,
  link: CampaignLink,
  slot: DisplaySlotRequest,
): { anchor: HTMLAnchorElement; image: HTMLImageElement } {
  const anchor = document.createElement('a');
  anchor.href = link.href;
  anchor.setAttribute(PROMO_ATTRIBUTE, campaign.kind.toLowerCase());
  anchor.dataset.campaignId = campaign.id;
  if (link.kind === 'external') {
    anchor.target = '_blank';
    anchor.rel = EXTERNAL_PROMO_REL;
  }
  anchor.style.display = 'block';
  anchor.style.width = '100%';
  anchor.style.height = '100%';

  const image = document.createElement('img');
  image.src = campaign.imageUrl;
  image.alt = campaign.altText;
  image.width = slot.width;
  image.height = slot.height;
  image.decoding = 'async';
  image.style.width = '100%';
  image.style.height = '100%';
  image.style.objectFit = 'contain';
  anchor.append(image);
  return { anchor, image };
}

/** Creates the `internal_promo` adapter. */
export function createInternalPromoProvider({
  mediaOrigins = [],
}: InternalPromoOptions = {}): AdProviderAdapter {
  return {
    name: 'internal_promo',
    formats: ['DISPLAY'],
    load: (config) => {
      const parsed = InternalPromoPublicConfigSchema.safeParse(config ?? {});
      return Promise.resolve(
        parsed.success ? { outcome: 'loaded' } : { outcome: 'error', detail: 'invalid-config' },
      );
    },
    fillDisplay: (target, slot): Promise<DisplayFillResult> => {
      const campaign = pickRunningCampaign(slot.campaigns, slot.now);
      if (campaign === null) {
        return Promise.resolve({ outcome: 'unfilled', detail: 'no-campaign' });
      }
      const link = campaignLinkOf(campaign.targetUrl);
      if (campaign.imageUrl.trim() === '' || !isSafeImageUrl(campaign.imageUrl, mediaOrigins)) {
        return Promise.resolve({ outcome: 'unfilled', detail: 'no-image' });
      }
      if (link === null) {
        return Promise.resolve({ outcome: 'unfilled', detail: 'unsafe-link' });
      }
      const { anchor, image } = drawPromo(target.ownerDocument, campaign, link, slot);
      return new Promise<DisplayFillResult>((resolve) => {
        image.addEventListener('load', () => resolve({ outcome: 'filled' }), { once: true });
        image.addEventListener(
          'error',
          () => {
            anchor.remove();
            resolve({ outcome: 'unfilled', detail: 'image-failed' });
          },
          { once: true },
        );
        target.replaceChildren(anchor);
      });
    },
    clear: (target) => {
      for (const drawn of target.querySelectorAll(`[${PROMO_ATTRIBUTE}]`)) {
        drawn.remove();
      }
    },
  };
}
