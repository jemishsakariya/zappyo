import { describe, expect, it } from 'vitest';

import { freshPage, slotRequest } from '../ad.test-helpers.js';
import { FULL_CONSENT, NO_CONSENT, type ConsentState } from '../consent.js';
import {
  adsbygoogleScriptUrl,
  AdsenseDisplayConfigSchema,
  createAdsenseDisplayProvider,
} from './adsense-display.provider.js';

const PUBLISHER_ID = 'ca-pub-1234567890123456';
const NON_PERSONALISED: ConsentState = { ...FULL_CONSENT, personalisedAdsAllowed: false };

/** An AdSense adapter on a page of its own, loaded with consent for everything. */
async function setUp(config: Record<string, unknown> = {}, consent = FULL_CONSENT) {
  const page = freshPage();
  const provider = createAdsenseDisplayProvider({ document: page.document });
  const loading = provider.load({ publisherId: PUBLISHER_ID, ...config }, consent);
  const scripts = () => [...page.document.querySelectorAll('script')];
  scripts()[0]?.dispatchEvent(new Event('load'));
  const loaded = await loading;
  return { ...page, provider, loaded, scripts };
}

/** The `adsbygoogle` queue of the page, as Google's script reads it. */
function queueOf(view: Window): unknown {
  return Reflect.get(view, 'adsbygoogle');
}

/** The commands on the page's queue while it is still an array. */
function commandsOf(view: Window): unknown[] | null {
  const queue = queueOf(view);
  return Array.isArray(queue) ? queue.slice() : null;
}

describe('the AdSense display provider', () => {
  it('validates its configuration', () => {
    expect(AdsenseDisplayConfigSchema.parse({ publisherId: PUBLISHER_ID })).toEqual({
      publisherId: PUBLISHER_ID,
      testMode: false,
    });
    for (const invalid of [{}, { publisherId: 'pub-1' }, { publisherId: PUBLISHER_ID, src: 'x' }]) {
      expect(AdsenseDisplayConfigSchema.safeParse(invalid).success).toBe(false);
    }
  });

  it('answers an invalid configuration with an error and loads nothing', async () => {
    const page = freshPage();
    const provider = createAdsenseDisplayProvider({ document: page.document });
    await expect(provider.load({ publisherId: 'nope' }, FULL_CONSENT)).resolves.toEqual({
      outcome: 'error',
      detail: 'invalid-config',
    });
    expect(page.document.querySelector('script')).toBeNull();
    await expect(provider.fillDisplay(page.box, slotRequest())).resolves.toEqual({
      outcome: 'error',
      detail: 'not-loaded',
    });
  });

  it('loads the script once with the publisher id, however many slots fill', async () => {
    const { provider, loaded, scripts, document, window } = await setUp();
    expect(loaded).toEqual({ outcome: 'loaded' });
    expect(scripts().map((script) => script.getAttribute('src'))).toEqual([
      'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-1234567890123456',
    ]);
    expect(scripts()[0]?.async).toBe(true);
    expect(scripts()[0]?.getAttribute('crossorigin')).toBe('anonymous');
    for (const key of ['game_below_player', 'game_sidebar', 'home_leaderboard']) {
      const box = document.createElement('div');
      document.body.append(box);
      void provider.fillDisplay(box, slotRequest({ placementKey: key }));
    }
    await Promise.resolve();
    await Promise.resolve();
    expect(scripts()).toHaveLength(1);
    expect(document.querySelectorAll('ins.adsbygoogle')).toHaveLength(3);
    expect(commandsOf(window)).toEqual([{}, {}, {}]);
  });

  it('loads nothing without consent for ads, and fills nothing', async () => {
    const { loaded, scripts, provider, box, window } = await setUp({}, NO_CONSENT);
    expect(loaded).toEqual({ outcome: 'no_consent' });
    expect(scripts()).toHaveLength(0);
    await expect(provider.fillDisplay(box, slotRequest({ consent: NO_CONSENT }))).resolves.toEqual({
      outcome: 'no_consent',
    });
    expect(scripts()).toHaveLength(0);
    expect(queueOf(window)).toBeUndefined();
  });

  it('fills an ins in the reserved box with the client and slot ids', async () => {
    const { provider, box } = await setUp();
    void provider.fillDisplay(box, slotRequest());
    await Promise.resolve();
    const unit = box.querySelector('ins');
    expect(unit?.className).toBe('adsbygoogle');
    expect(unit?.getAttribute('data-ad-client')).toBe(PUBLISHER_ID);
    expect(unit?.getAttribute('data-ad-slot')).toBe('1234567890');
    expect(unit?.style.width).toBe('728px');
    expect(unit?.style.height).toBe('90px');
    expect(unit?.getAttribute('data-adtest')).toBeNull();
    expect(unit?.getAttribute('data-tag-for-age-treatment')).toBeNull();
  });

  it('adds Google’s test flag in test mode', async () => {
    const { provider, box } = await setUp({ testMode: true });
    void provider.fillDisplay(box, slotRequest());
    await Promise.resolve();
    expect(box.querySelector('ins')?.getAttribute('data-adtest')).toBe('on');

    const live = await setUp();
    void live.provider.fillDisplay(live.box, slotRequest({ testMode: true }));
    await Promise.resolve();
    expect(live.box.querySelector('ins')?.getAttribute('data-adtest')).toBe('on');
  });

  it.each<[string, ConsentState, boolean, number]>([
    ['personalised with full consent', FULL_CONSENT, false, 0],
    ['non-personalised without consent for personalisation', NON_PERSONALISED, false, 1],
    ['non-personalised on a child-directed page, whatever the consent', FULL_CONSENT, true, 1],
  ])('asks for ads %s', async (_case, consent, childDirected, npa) => {
    const { provider, box, window } = await setUp();
    void provider.fillDisplay(box, slotRequest({ consent, childDirected }));
    await Promise.resolve();
    expect(Reflect.get(Object(queueOf(window)), 'requestNonPersonalizedAds')).toBe(npa);
    const childTag = box.querySelector('ins')?.getAttribute('data-tag-for-age-treatment');
    expect(childTag).toBe(childDirected ? '1' : null);
  });

  it('answers filled or unfilled from the status Google writes', async () => {
    const { provider, document } = await setUp();
    const filledBox = document.createElement('div');
    const unfilledBox = document.createElement('div');
    document.body.append(filledBox, unfilledBox);
    const filled = provider.fillDisplay(filledBox, slotRequest());
    const unfilled = provider.fillDisplay(unfilledBox, slotRequest());
    await Promise.resolve();
    filledBox.querySelector('ins')?.setAttribute('data-ad-status', 'filled');
    unfilledBox.querySelector('ins')?.setAttribute('data-ad-status', 'unfilled');
    await expect(filled).resolves.toEqual({ outcome: 'filled' });
    await expect(unfilled).resolves.toEqual({ outcome: 'unfilled' });
  });

  it('answers blocked when the script cannot load, and draws nothing', async () => {
    const page = freshPage();
    const provider = createAdsenseDisplayProvider({ document: page.document });
    const loading = provider.load({ publisherId: PUBLISHER_ID }, FULL_CONSENT);
    page.document.querySelector('script')?.dispatchEvent(new Event('error'));
    await expect(loading).resolves.toEqual({ outcome: 'blocked' });
    await expect(provider.fillDisplay(page.box, slotRequest())).resolves.toEqual({
      outcome: 'blocked',
    });
    expect(page.box.childElementCount).toBe(0);
    expect(page.document.querySelectorAll('script')).toHaveLength(1);
  });

  it('answers an error for a slot without a valid unit', async () => {
    const { provider, box } = await setUp();
    for (const unitId of [null, 'abc']) {
      await expect(provider.fillDisplay(box, slotRequest({ unitId }))).resolves.toEqual({
        outcome: 'error',
        detail: 'no-unit',
      });
    }
  });

  it('pushes to Google’s own queue object once the script has replaced the array', async () => {
    const { provider, box, window } = await setUp();
    const pushed: unknown[] = [];
    const googleQueue = { push: (command: unknown) => pushed.push(command) };
    Reflect.set(window, 'adsbygoogle', googleQueue);
    void provider.fillDisplay(box, slotRequest());
    await Promise.resolve();
    expect(pushed).toEqual([{}]);
    expect(queueOf(window)).toBe(googleQueue);
  });

  it('clears only the units it drew', async () => {
    const { provider, box } = await setUp();
    void provider.fillDisplay(box, slotRequest());
    await Promise.resolve();
    box.append(box.ownerDocument.createElement('p'));
    provider.clear(box);
    expect([...box.children].map((child) => child.tagName)).toEqual(['P']);
  });

  it('gives the script element the page’s nonce', async () => {
    const page = freshPage();
    const provider = createAdsenseDisplayProvider({ document: page.document, nonce: 'abc123' });
    void provider.load({ publisherId: PUBLISHER_ID }, FULL_CONSENT);
    await Promise.resolve();
    expect(page.document.querySelector('script')?.nonce).toBe('abc123');
    expect(adsbygoogleScriptUrl('ca-pub-1')).toBe(
      'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-1',
    );
  });
});
