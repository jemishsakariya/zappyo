/**
 * `adsense_display` (P5-FE-07): Google AdSense display units in our reserved boxes. Live delivery waits for
 * Google's approval of the site (ads-and-consent.md section 10); everything here is tested without
 * reaching Google.
 *
 * - The script (`adsbygoogle.js?client=<publisher id>`) is added once per page, however many slots there
 *   are, and only when consent allows provider ads. A script that fails to load (an ad blocker) is `blocked`.
 * - Each slot is one `<ins class="adsbygoogle">` in the reserved box with `data-ad-client` and
 *   `data-ad-slot`, then one `push({})` on the queue.
 * - Non-personalised ads (`requestNonPersonalizedAds = 1`) whenever consent does not allow personalised ads
 *   or the page is child-directed; a child-directed page also tags the request for child treatment.
 * - Test mode adds Google's test flag `data-adtest="on"`.
 * - Google marks the `<ins>` with `data-ad-status`: `filled` or `unfilled`. With no answer the registry's
 *   time limit gives `timeout`.
 */
import { AdsenseSlotIdSchema, GooglePublisherIdSchema } from '@zappyo/validation';
import { z } from 'zod';

import { adsbygoogleQueueOf } from '../adsbygoogle.js';
import { loadScriptOnce, type ScriptLoadOutcome } from '../script-loader.js';
import {
  allowsPersonalisedAds,
  type AdLoadResult,
  type AdProviderAdapter,
  type DisplayFillResult,
  type DisplaySlotRequest,
} from '../types.js';

/** Google's ad tag; the same script serves AdSense display and H5 Games Ads. */
export const ADSBYGOOGLE_SCRIPT_URL =
  'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js';

/**
 * Tags a request for child treatment ("Tag a site or ad request for age restricted treatment",
 * https://support.google.com/adsense/answer/3248194, asynchronous ad code: `data-tag-for-age-treatment="1"`
 * on the `<ins>`; read on 2026-12-16). It replaces the deprecated child-directed tag (TFCD). Confirm it again
 * against Google's policy when the site is approved, before real ads run.
 */
export const CHILD_TREATMENT_ATTRIBUTE = 'data-tag-for-age-treatment';
const CHILD_TREATMENT = '1';

/** The status Google writes on a filled or unfilled `<ins>`. */
const AD_STATUS_ATTRIBUTE = 'data-ad-status';

/** Marks the `<ins>` this adapter drew, so `clear` removes only that. */
const ADSENSE_ATTRIBUTE = 'data-zappyo-adsense';

export const AdsenseDisplayConfigSchema = z.strictObject({
  publisherId: GooglePublisherIdSchema,
  /** Admin test mode: every unit carries Google's test flag. */
  testMode: z.boolean().default(false),
});

/** What the adapter needs from the public ad configuration. */
export type AdsenseDisplayConfig = z.infer<typeof AdsenseDisplayConfigSchema>;

/** The script's address for one publisher. */
export function adsbygoogleScriptUrl(publisherId: string): string {
  return `${ADSBYGOOGLE_SCRIPT_URL}?client=${encodeURIComponent(publisherId)}`;
}

export interface AdsenseDisplayProviderOptions {
  /** The page the script goes into; the global `document` when not given. */
  readonly document?: Document;
  /** The page's CSP nonce, for the script element. */
  readonly nonce?: string;
}

/** The unit drawn in the reserved box, with every flag the request needs. */
function drawUnit(
  document: Document,
  config: AdsenseDisplayConfig,
  unitId: string,
  slot: DisplaySlotRequest,
): HTMLModElement {
  const unit = document.createElement('ins');
  unit.className = 'adsbygoogle';
  unit.setAttribute(ADSENSE_ATTRIBUTE, slot.placementKey);
  unit.style.display = 'inline-block';
  unit.style.width = `${String(slot.width)}px`;
  unit.style.height = `${String(slot.height)}px`;
  unit.dataset.adClient = config.publisherId;
  unit.dataset.adSlot = unitId;
  if (config.testMode || slot.testMode) {
    unit.dataset.adtest = 'on';
  }
  if (slot.childDirected) {
    unit.setAttribute(CHILD_TREATMENT_ATTRIBUTE, CHILD_TREATMENT);
  }
  return unit;
}

/** Resolves once Google marks the unit `filled` or `unfilled`. */
function waitForStatus(unit: HTMLModElement): Promise<DisplayFillResult> {
  return new Promise<DisplayFillResult>((resolve) => {
    const read = (): boolean => {
      const status = unit.getAttribute(AD_STATUS_ATTRIBUTE);
      if (status === 'filled' || status === 'unfilled') {
        resolve({ outcome: status });
        return true;
      }
      return false;
    };
    if (read()) {
      return;
    }
    const Observer = unit.ownerDocument.defaultView?.MutationObserver;
    if (Observer === undefined) {
      return;
    }
    const observer = new Observer(() => {
      if (read()) {
        observer.disconnect();
      }
    });
    observer.observe(unit, { attributes: true, attributeFilter: [AD_STATUS_ATTRIBUTE] });
  });
}

/** Creates the `adsense_display` adapter. */
export function createAdsenseDisplayProvider(
  options: AdsenseDisplayProviderOptions = {},
): AdProviderAdapter {
  let config: AdsenseDisplayConfig | null = null;

  function loadScript(document: Document, publisherId: string): Promise<ScriptLoadOutcome> {
    return loadScriptOnce(document, adsbygoogleScriptUrl(publisherId), {
      ...(options.nonce === undefined ? {} : { nonce: options.nonce }),
    });
  }

  return {
    name: 'adsense_display',
    formats: ['DISPLAY'],
    load: async (rawConfig, consent): Promise<AdLoadResult> => {
      const parsed = AdsenseDisplayConfigSchema.safeParse(rawConfig);
      if (!parsed.success) {
        return { outcome: 'error', detail: 'invalid-config' };
      }
      config = parsed.data;
      if (!consent.adsAllowed) {
        return { outcome: 'no_consent' };
      }
      const outcome = await loadScript(options.document ?? document, config.publisherId);
      return { outcome };
    },
    fillDisplay: async (target, slot): Promise<DisplayFillResult> => {
      if (config === null) {
        return { outcome: 'error', detail: 'not-loaded' };
      }
      if (!slot.consent.adsAllowed) {
        return { outcome: 'no_consent' };
      }
      const unitId = AdsenseSlotIdSchema.safeParse(slot.unitId);
      if (!unitId.success) {
        return { outcome: 'error', detail: 'no-unit' };
      }
      const document = target.ownerDocument;
      const view = document.defaultView;
      if (view === null) {
        return { outcome: 'error', detail: 'no-window' };
      }
      if ((await loadScript(document, config.publisherId)) === 'blocked') {
        return { outcome: 'blocked' };
      }
      const unit = drawUnit(document, config, unitId.data, slot);
      target.replaceChildren(unit);
      const queue = adsbygoogleQueueOf(view);
      queue.setNonPersonalised(!allowsPersonalisedAds(slot));
      queue.push({});
      return waitForStatus(unit);
    },
    clear: (target) => {
      for (const drawn of target.querySelectorAll(`[${ADSENSE_ATTRIBUTE}]`)) {
        drawn.remove();
      }
    },
  };
}
