/**
 * Google's ad code, faked, and a game's own ad requests, for the ad tests here and in the end-to-end
 * scenarios (`@web-tests/ad-fakes`). No test reaches Google: each answers Google's script itself with
 * `page.route`, and `stopGoogleAdHosts` stops and records anything else bound for a Google ad host.
 */
import type { BrowserContext, Frame, Locator, Page } from '@playwright/test';
import { z } from 'zod';

/** Google's AdSense script, as the `adsense_display` adapter asks for it. */
export const ADSBYGOOGLE = '**/pagead/js/adsbygoogle.js*';

/**
 * Google's tag, faked: it marks every unit it is asked to fill as filled, as the real tag does with
 * `data-ad-status`.
 */
export const FAKE_ADSBYGOOGLE = `(function () {
  function mark() {
    document.querySelectorAll('ins.adsbygoogle:not([data-ad-status])').forEach(function (unit) {
      unit.setAttribute('data-ad-status', 'filled');
    });
  }
  window.adsbygoogle = { push: function () { setTimeout(mark, 0); }, requestNonPersonalizedAds: 0 };
  mark();
})();`;

/** Google's tag, faked, answering that it has no ad for any unit. */
export const UNFILLED_ADSBYGOOGLE = FAKE_ADSBYGOOGLE.replace("'filled'", "'unfilled'");

/**
 * The ad slots still drawn as ads (waiting or filled). A slot that was given up is either gone or, while
 * it is on the screen, `emptied`: its room kept, without its label, so the page does not move.
 */
export function shownSlots(page: Page): Locator {
  return page.locator('[data-ad-placement]:not([data-ad-state="emptied"])');
}

/** Google's ad hosts. */
export const GOOGLE_AD_HOSTS =
  /^https:\/\/([a-z0-9-]+\.)*(googlesyndication\.com|doubleclick\.net|googletagservices\.com|googleadservices\.com|adtrafficquality\.google)\//;

/**
 * Stops every request bound for a Google ad host that a page route of the test did not answer first, and
 * returns the list of them: a test expects it to stay empty.
 */
export async function stopGoogleAdHosts(context: BrowserContext): Promise<string[]> {
  const reached: string[] = [];
  await context.route(GOOGLE_AD_HOSTS, (route) => {
    reached.push(route.request().url());
    return route.abort('blockedbyclient');
  });
  return reached;
}

export type GameAdAnswer = { status: string; rewarded: boolean; events: string[] };

/**
 * Asks for an ad from inside the game, as a game at a natural break does, through the real SDK in the
 * game's frame (the Canvas SDK example). The SDK's pause and resume events are recorded until the answer
 * comes; read it with `gameAdAnswer`.
 */
export async function startGameAd(
  frame: Frame,
  adType: 'interstitial' | 'rewarded',
): Promise<void> {
  await frame.evaluate((type) => {
    const sdk: unknown = Reflect.get(window, 'ZappyoGameSDK');
    if (typeof sdk !== 'object' || sdk === null) {
      throw new Error('The SDK is not on the game page.');
    }
    const events: string[] = [];
    const on: unknown = Reflect.get(sdk, 'on');
    const requestAd: unknown = Reflect.get(sdk, 'requestAd');
    if (typeof on !== 'function' || typeof requestAd !== 'function') {
      throw new Error('The SDK has no on or requestAd.');
    }
    on.call(sdk, 'pause', () => events.push('pause'));
    on.call(sdk, 'resume', () => events.push('resume'));
    const answer: Promise<unknown> = Promise.resolve(requestAd.call(sdk, type)).then(
      (result: unknown) => ({ ...(typeof result === 'object' ? result : {}), events }),
    );
    Reflect.set(window, '__adAnswer', answer);
  }, adType);
}

/** The game's answer to the ad it asked for, once it comes, with the SDK events seen until then. */
export async function gameAdAnswer(frame: Frame): Promise<GameAdAnswer> {
  const answer: unknown = await frame.evaluate((): unknown => Reflect.get(window, '__adAnswer'));
  return z
    .object({ status: z.string(), rewarded: z.boolean(), events: z.array(z.string()) })
    .parse(answer);
}
