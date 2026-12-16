/**
 * The player's ad breaks (P5-FE-08 mid-game, P5-FE-10 pre-game): the controller asks the page's
 * `adBreaks` host, pauses and resumes the game around an allowed break, and always answers the game.
 */
import type { AdBreakRequest, AdBreakResult, AdProviderName } from '@zappyo/ad-providers';
import { FULL_CONSENT } from '@zappyo/ad-providers';
import { parseMessage, type MessagePayload } from '@zappyo/game-sdk';
import { ADS_OFF_CONFIG, type PublicAdsConfig } from '@zappyo/validation';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  fakePage,
  gameMessage,
  PRODUCTION,
  SAMPLE_GAME,
  type FakePage,
} from '../adapters/adapter.test-helpers.js';
import {
  AD_UNAVAILABLE,
  createAdBreakHost,
  type AdBreakAnswer,
  type AdBreakHost,
} from '../ads/ad-break-host.js';
import type { InGameAdDecision, InGameAdRequest } from '../ads/in-game-ad-decision.js';
import {
  AD_BREAK_GUARD_MS,
  createPlayerController,
  PRE_GAME_AD_REQUEST,
} from './player-controller.js';
import type { PlayerEvent } from './player-machine.js';
import { DESKTOP, manualClock } from './player.test-helpers.js';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

const ORIGIN = 'https://g7k2m9xq4.play.zappyo.games';
const ALLOWED: InGameAdDecision = { allowed: true, provider: 'test' };
const MOMENT_OFF: InGameAdDecision = { allowed: false, reason: 'moment-off' };
const MID_GAME_INTERSTITIAL: InGameAdRequest = { format: 'INTERSTITIAL', moment: 'mid-game' };

/** Lets promise callbacks run (the fake timers do not touch them). */
async function settle(): Promise<void> {
  for (let turn = 0; turn < 5; turn += 1) {
    await Promise.resolve();
  }
}

interface RunningBreak {
  readonly request: InGameAdRequest;
  readonly resolve: (answer: AdBreakAnswer) => void;
  readonly reject: (error: Error) => void;
}

/**
 * A host the test controls: its decision for each moment (by default mid-game ads only), and each break it
 * runs until the test ends it.
 */
function fakeAdHost(decisions: { midGame?: InGameAdDecision; preGame?: InGameAdDecision } = {}) {
  const { midGame = ALLOWED, preGame = MOMENT_OFF } = decisions;
  const runs: RunningBreak[] = [];
  const decide = vi.fn((request: InGameAdRequest): InGameAdDecision =>
    request.moment === 'mid-game' ? midGame : preGame,
  );
  const host: AdBreakHost = {
    decide,
    run: (request) =>
      new Promise<AdBreakAnswer>((resolve, reject) => {
        runs.push({ request, resolve, reject });
      }),
  };
  return { host, runs, decide };
}

function setUp(adBreaks?: AdBreakHost) {
  const page = fakePage();
  const time = manualClock();
  const events: PlayerEvent[] = [];
  const controller = createPlayerController({
    game: { ...SAMPLE_GAME, capabilities: ['LIFECYCLE', 'ADS_INTERSTITIAL', 'ADS_REWARDED'] },
    hosting: PRODUCTION,
    host: () => page.host,
    detectEnvironment: () => DESKTOP,
    clock: time.clock,
  });
  controller.setCallbacks({
    onEvent: (event) => events.push(event),
    ...(adBreaks === undefined ? {} : { adBreaks }),
  });
  return {
    page,
    time,
    controller,
    events,
    state: () => controller.getView().snapshot.state,
    adBreak: () => controller.getView().adBreak,
  };
}

/** Each message the host posted after the given count, as `type` plus payload. */
function postedSince(page: FakePage, count: number): Array<[string, unknown]> {
  return page.posted.slice(count).map(({ message }) => {
    const parsed = parseMessage(message, 'host-to-game');
    return parsed.ok ? [parsed.message.type, parsed.message.payload] : ['invalid', null];
  });
}

/** A game that runs: Play, the frame, the SDK hello and game_ready. Returns the session id. */
function playGame(setup: ReturnType<typeof setUp>): string {
  const { controller, page } = setup;
  controller.start();
  controller.play();
  controller.attachFrame(page.frame);
  page.post(gameMessage('sdk_hello', { sdkVersion: '1.0.0' }), ORIGIN);
  const init = parseMessage(page.posted.at(-1)?.message, 'host-to-game');
  if (!init.ok || init.message.sessionId === undefined) {
    throw new Error('The host did not answer the hello.');
  }
  const { sessionId } = init.message;
  page.post(gameMessage('game_ready', {}, { sessionId }), ORIGIN);
  expect(setup.state()).toBe('playing');
  return sessionId;
}

function requestAd(
  page: FakePage,
  sessionId: string,
  adType: MessagePayload<'ad_request'>['adType'],
  requestId = 'ad-request-1',
): void {
  page.post(gameMessage('ad_request', { adType }, { sessionId, requestId }), ORIGIN);
}

describe('mid-game ad breaks', () => {
  it('pauses the game, runs the break, then resumes it and answers', async () => {
    const { host, runs } = fakeAdHost();
    const setup = setUp(host);
    const sessionId = playGame(setup);
    const before = setup.page.posted.length;

    requestAd(setup.page, sessionId, 'interstitial');
    expect(postedSince(setup.page, before)).toEqual([['host_pause', { reason: 'ad' }]]);
    expect(setup.adBreak()).toEqual(MID_GAME_INTERSTITIAL);
    await settle();
    expect(runs.map((run) => run.request)).toEqual([MID_GAME_INTERSTITIAL]);

    runs[0]?.resolve({ status: 'shown', rewarded: false });
    await settle();
    expect(postedSince(setup.page, before)).toEqual([
      ['host_pause', { reason: 'ad' }],
      ['host_resume', { reason: 'ad' }],
      ['ad_result', { status: 'shown', rewarded: false }],
    ]);
    expect(setup.adBreak()).toBeNull();
    // The guard is cancelled: no timer is left.
    expect(setup.time.liveTimers()).toBe(0);
  });

  it('asks for a rewarded ad and passes the host’s reward on', async () => {
    const { host, runs, decide } = fakeAdHost();
    const setup = setUp(host);
    const sessionId = playGame(setup);
    const before = setup.page.posted.length;

    requestAd(setup.page, sessionId, 'rewarded');
    expect(decide).toHaveBeenCalledWith({ format: 'REWARDED', moment: 'mid-game' });
    await settle();
    runs[0]?.resolve({ status: 'shown', rewarded: true });
    await settle();
    expect(postedSince(setup.page, before).at(-1)).toEqual([
      'ad_result',
      { status: 'shown', rewarded: true },
    ]);
  });

  it('refuses at once, without a pause, when the host says no', async () => {
    const { host, runs } = fakeAdHost({ midGame: { allowed: false, reason: 'too-soon' } });
    const setup = setUp(host);
    const sessionId = playGame(setup);
    const before = setup.page.posted.length;

    requestAd(setup.page, sessionId, 'interstitial');
    await settle();
    expect(postedSince(setup.page, before)).toEqual([['ad_result', AD_UNAVAILABLE]]);
    expect(runs).toEqual([]);
    expect(setup.adBreak()).toBeNull();
  });

  it('refuses at once when the host throws while deciding', () => {
    const host: AdBreakHost = {
      decide: (request) => {
        if (request.moment === 'mid-game') {
          throw new Error('broken host');
        }
        return MOMENT_OFF;
      },
      run: () => Promise.resolve(AD_UNAVAILABLE),
    };
    const setup = setUp(host);
    const sessionId = playGame(setup);
    const before = setup.page.posted.length;
    requestAd(setup.page, sessionId, 'interstitial');
    expect(postedSince(setup.page, before)).toEqual([['ad_result', AD_UNAVAILABLE]]);
  });

  it('refuses at once without a host', () => {
    const setup = setUp();
    const sessionId = playGame(setup);
    const before = setup.page.posted.length;
    requestAd(setup.page, sessionId, 'rewarded');
    expect(postedSince(setup.page, before)).toEqual([['ad_result', AD_UNAVAILABLE]]);
  });

  it('refuses a request while the game is still loading, without asking the host', () => {
    const { host, decide } = fakeAdHost();
    const setup = setUp(host);
    setup.controller.start();
    setup.controller.play();
    setup.controller.attachFrame(setup.page.frame);
    setup.page.post(gameMessage('sdk_hello', { sdkVersion: '1.0.0' }), ORIGIN);
    const init = parseMessage(setup.page.posted.at(-1)?.message, 'host-to-game');
    const sessionId = init.ok ? init.message.sessionId : undefined;
    const before = setup.page.posted.length;

    requestAd(setup.page, sessionId ?? '', 'interstitial');
    expect(setup.state()).toBe('loading');
    expect(postedSince(setup.page, before)).toEqual([['ad_result', AD_UNAVAILABLE]]);
    // Only the pre-game question, when Play was pressed.
    expect(decide.mock.calls).toEqual([[PRE_GAME_AD_REQUEST]]);
  });

  it('refuses a second request while a break runs, and runs only one', async () => {
    const { host, runs } = fakeAdHost();
    const setup = setUp(host);
    const sessionId = playGame(setup);
    const before = setup.page.posted.length;

    requestAd(setup.page, sessionId, 'interstitial', 'ad-request-1');
    requestAd(setup.page, sessionId, 'rewarded', 'ad-request-2');
    await settle();
    expect(postedSince(setup.page, before)).toEqual([
      ['host_pause', { reason: 'ad' }],
      ['ad_result', AD_UNAVAILABLE],
    ]);
    expect(runs).toHaveLength(1);
  });

  it('resumes and answers "no ad" when the host fails', async () => {
    const { host, runs } = fakeAdHost();
    const setup = setUp(host);
    const sessionId = playGame(setup);
    const before = setup.page.posted.length;

    requestAd(setup.page, sessionId, 'rewarded');
    await settle();
    runs[0]?.reject(new Error('provider failed'));
    await settle();
    expect(postedSince(setup.page, before)).toEqual([
      ['host_pause', { reason: 'ad' }],
      ['host_resume', { reason: 'ad' }],
      ['ad_result', AD_UNAVAILABLE],
    ]);
  });

  it('resumes and answers "no ad" when the host throws instead of returning a promise', async () => {
    const host: AdBreakHost = {
      decide: (request) => (request.moment === 'mid-game' ? ALLOWED : MOMENT_OFF),
      run: () => {
        throw new Error('broken host');
      },
    };
    const setup = setUp(host);
    const sessionId = playGame(setup);
    const before = setup.page.posted.length;
    requestAd(setup.page, sessionId, 'interstitial');
    await settle();
    expect(postedSince(setup.page, before)).toEqual([
      ['host_pause', { reason: 'ad' }],
      ['host_resume', { reason: 'ad' }],
      ['ad_result', AD_UNAVAILABLE],
    ]);
    expect(setup.adBreak()).toBeNull();
  });

  it('gives up on a break that never ends after the guard time, and ignores its late answer', async () => {
    const { host, runs } = fakeAdHost();
    const setup = setUp(host);
    const sessionId = playGame(setup);
    const before = setup.page.posted.length;

    requestAd(setup.page, sessionId, 'rewarded');
    await settle();
    setup.time.advance(AD_BREAK_GUARD_MS - 1);
    expect(setup.adBreak()).not.toBeNull();
    setup.time.advance(1);
    expect(setup.adBreak()).toBeNull();
    runs[0]?.resolve({ status: 'shown', rewarded: true });
    await settle();
    expect(postedSince(setup.page, before)).toEqual([
      ['host_pause', { reason: 'ad' }],
      ['host_resume', { reason: 'ad' }],
      ['ad_result', AD_UNAVAILABLE],
    ]);
  });

  it('keeps a hidden page paused after the break, and resumes once the page is shown', async () => {
    const { host, runs } = fakeAdHost();
    const setup = setUp(host);
    const sessionId = playGame(setup);
    const before = setup.page.posted.length;

    requestAd(setup.page, sessionId, 'interstitial');
    setup.controller.setPageHidden(true);
    await settle();
    runs[0]?.resolve({ status: 'shown', rewarded: false });
    await settle();
    setup.controller.setPageHidden(false);
    expect(postedSince(setup.page, before)).toEqual([
      ['host_pause', { reason: 'ad' }],
      ['ad_result', { status: 'shown', rewarded: false }],
      ['host_resume', { reason: 'visibility' }],
    ]);
  });

  it('sends no visibility pause or resume while a break holds the game', async () => {
    const { host, runs } = fakeAdHost();
    const setup = setUp(host);
    const sessionId = playGame(setup);
    const before = setup.page.posted.length;

    requestAd(setup.page, sessionId, 'interstitial');
    setup.controller.setPageHidden(true);
    setup.controller.setPageHidden(false);
    await settle();
    runs[0]?.resolve({ status: 'skipped', rewarded: false });
    await settle();
    expect(postedSince(setup.page, before)).toEqual([
      ['host_pause', { reason: 'ad' }],
      ['host_resume', { reason: 'ad' }],
      ['ad_result', { status: 'skipped', rewarded: false }],
    ]);
  });

  it('ends the break when the player leaves the page, and sends nothing more', async () => {
    const { host, runs } = fakeAdHost();
    const setup = setUp(host);
    const sessionId = playGame(setup);
    requestAd(setup.page, sessionId, 'interstitial');
    const before = setup.page.posted.length;

    setup.controller.stop();
    expect(setup.adBreak()).toBeNull();
    expect(setup.time.liveTimers()).toBe(0);
    runs[0]?.resolve({ status: 'shown', rewarded: false });
    await settle();
    expect(postedSince(setup.page, before)).toEqual([]);
  });

  it('keeps to the frequency limit with the real host: a second interstitial too soon is refused', async () => {
    const showAdBreak = vi.fn(
      (_provider: AdProviderName, _request: AdBreakRequest): Promise<AdBreakResult> =>
        Promise.resolve({ outcome: 'shown', rewarded: false }),
    );
    const config: PublicAdsConfig = {
      ...ADS_OFF_CONFIG,
      isEnabled: true,
      inGame: {
        ...ADS_OFF_CONFIG.inGame,
        formats: ['INTERSTITIAL'],
        provider: 'h5_games_ads',
        midGameAdsEnabled: true,
        interstitialMinSeconds: 180,
        interstitialMaxPerSession: 6,
      },
    };
    const host = createAdBreakHost({
      config,
      game: {
        slug: 'car-racing',
        capabilities: ['ADS_INTERSTITIAL'],
        isAdsEnabled: true,
        ageClassification: 'ALL_AGES',
      },
      consent: () => FULL_CONSENT,
      showAdBreak,
    });
    const setup = setUp(host);
    const sessionId = playGame(setup);
    const before = setup.page.posted.length;

    requestAd(setup.page, sessionId, 'interstitial', 'ad-request-1');
    await settle();
    requestAd(setup.page, sessionId, 'interstitial', 'ad-request-2');
    expect(postedSince(setup.page, before)).toEqual([
      ['host_pause', { reason: 'ad' }],
      ['host_resume', { reason: 'ad' }],
      ['ad_result', { status: 'shown', rewarded: false }],
      ['ad_result', AD_UNAVAILABLE],
    ]);
    expect(showAdBreak).toHaveBeenCalledTimes(1);
  });
});

describe('the pre-game ad', () => {
  const PRE_GAME_ALLOWED = { preGame: ALLOWED } as const;

  it('runs in the advert state between Play and loading, then loads the game', async () => {
    const { host, runs, decide } = fakeAdHost(PRE_GAME_ALLOWED);
    const setup = setUp(host);
    setup.controller.start();
    setup.controller.play();

    expect(decide).toHaveBeenCalledWith(PRE_GAME_AD_REQUEST);
    expect(setup.state()).toBe('advert');
    expect(setup.adBreak()).toEqual(PRE_GAME_AD_REQUEST);
    expect(setup.events).toEqual([{ type: 'play-click' }, { type: 'pre-game-ad' }]);
    await settle();
    expect(runs.map((run) => run.request)).toEqual([PRE_GAME_AD_REQUEST]);

    runs[0]?.resolve({ status: 'shown', rewarded: false });
    await settle();
    expect(setup.state()).toBe('loading');
    expect(setup.adBreak()).toBeNull();
    expect(setup.events.at(-1)).toEqual({ type: 'load-start', loadCount: 1, cause: 'play' });
  });

  it('loads at once when the host says no', () => {
    const { host, runs } = fakeAdHost({ preGame: MOMENT_OFF });
    const setup = setUp(host);
    setup.controller.start();
    setup.controller.play();
    expect(setup.state()).toBe('loading');
    expect(runs).toEqual([]);
    expect(setup.events.map((event) => event.type)).toEqual(['play-click', 'load-start']);
  });

  it('loads at once without a host', () => {
    const setup = setUp();
    setup.controller.start();
    setup.controller.play();
    expect(setup.state()).toBe('loading');
  });

  it('loads when the break fails', async () => {
    const { host, runs } = fakeAdHost(PRE_GAME_ALLOWED);
    const setup = setUp(host);
    setup.controller.start();
    setup.controller.play();
    await settle();
    runs[0]?.reject(new Error('provider failed'));
    await settle();
    expect(setup.state()).toBe('loading');
  });

  it('loads when the break never ends, after the guard time', async () => {
    const { host } = fakeAdHost(PRE_GAME_ALLOWED);
    const setup = setUp(host);
    setup.controller.start();
    setup.controller.play();
    await settle();
    setup.time.advance(AD_BREAK_GUARD_MS - 1);
    expect(setup.state()).toBe('advert');
    setup.time.advance(1);
    expect(setup.state()).toBe('loading');
  });

  it('loads nothing when the player leaves during the ad, and starts over from idle', async () => {
    const { host, runs } = fakeAdHost(PRE_GAME_ALLOWED);
    const setup = setUp(host);
    setup.controller.start();
    setup.controller.play();
    setup.controller.stop();
    expect(setup.adBreak()).toBeNull();
    runs.at(-1)?.resolve({ status: 'shown', rewarded: false });
    await settle();
    expect(setup.events.map((event) => event.type)).toEqual(['play-click', 'pre-game-ad']);

    setup.controller.start();
    expect(setup.state()).toBe('idle');
  });
});
